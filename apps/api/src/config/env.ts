import { z } from 'zod';

/** Injection token for the parsed, validated environment. */
export const ENV = Symbol('ENV');

const flag = z.enum(['true', 'false']).transform((v) => v === 'true');
const num = (def: number, min = 0, max = Number.MAX_SAFE_INTEGER) => z.coerce.number().int().min(min).max(max).default(def);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: num(4000, 1, 65535),
  /** Public origin of the web app. Used for CORS, the Origin check and links. */
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  /** Comma-separated extra origins allowed to call the API with cookies. Defaults to APP_BASE_URL. */
  ALLOWED_ORIGINS: z.string().default(''),
  /** Number of reverse proxies in front of the API (nginx = 1) so req.ip is the real client. */
  TRUST_PROXY: num(0, 0, 10),

  /** Runtime connection. Must be the limited `forma_app` role so row level security applies. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DB_POOL_MAX: num(10, 1, 200),
  /**
   * Development/test only: run `SET ROLE <role>` on every new connection. A single-user database such as PGlite
   * cannot log in as forma_app, so the harness connects as its only user and drops to forma_app this way.
   */
  DB_SET_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, 'DB_SET_ROLE must be a plain role name')
    .optional(),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  APP_ENCRYPTION_KEY: z.string().refine(
    (v) => {
      try {
        return Buffer.from(v, 'base64').length === 32;
      } catch {
        return false;
      }
    },
    'APP_ENCRYPTION_KEY must be 32 random bytes, base64 encoded (openssl rand -base64 32)',
  ),
  COOKIE_SECURE: flag.optional(),
  SESSION_ABSOLUTE_DAYS: num(7, 1, 90),
  SESSION_IDLE_HOURS: num(12, 1, 24 * 30),
  LOGIN_MAX_FAILURES: num(5, 1, 50),
  LOGIN_LOCK_MINUTES: num(15, 1, 24 * 60),

  RATE_LIMIT_ENABLED: flag.default(true),
  RATE_LIMIT_API_PER_MIN: num(600, 1),
  RATE_LIMIT_LOGIN_PER_15MIN: num(10, 1),

  /** Lets staff pretend to be a WhatsApp customer. Off by default in production. */
  SIMULATOR_ENABLED: flag.optional(),

  /** Lets CUSTOM AI connections point at private/loopback addresses (self-hosted models). Off by default. */
  AI_ALLOW_PRIVATE_BASE_URLS: flag.default(false),
  AI_REQUEST_TIMEOUT_MS: num(45_000, 1000, 300_000),
  AI_BATCH_WINDOW_DEFAULT_SECONDS: num(4, 0, 30),

  /** Fixed Meta host for WhatsApp Cloud API calls. Overridable only outside production (tests use a local mock). */
  WHATSAPP_GRAPH_BASE_URL: z.string().url().default('https://graph.facebook.com'),
  WHATSAPP_REQUEST_TIMEOUT_MS: num(15_000, 1000, 120_000),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./.data/uploads'),
  MEDIA_URL_TTL_SECONDS: num(600, 30, 86_400),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: flag.default(true),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export interface Env {
  nodeEnv: 'development' | 'test' | 'production';
  isProd: boolean;
  isTest: boolean;
  port: number;
  appBaseUrl: string;
  allowedOrigins: string[];
  trustProxy: number;
  databaseUrl: string;
  dbPoolMax: number;
  dbSetRole: string | undefined;
  redisUrl: string;
  sessionSecret: string;
  encryptionKey: Buffer;
  cookieSecure: boolean;
  sessionAbsoluteMs: number;
  sessionIdleMs: number;
  loginMaxFailures: number;
  loginLockMs: number;
  rateLimit: { enabled: boolean; apiPerMin: number; loginPer15Min: number };
  simulatorEnabled: boolean;
  ai: { allowPrivateBaseUrls: boolean; requestTimeoutMs: number; defaultBatchWindowSeconds: number };
  whatsapp: { graphBaseUrl: string; requestTimeoutMs: number };
  storage: {
    driver: 'local' | 's3';
    localDir: string;
    urlTtlSeconds: number;
    s3: { endpoint?: string; region: string; bucket?: string; accessKeyId?: string; secretAccessKey?: string; forcePathStyle: boolean };
  };
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
}

const WEAK_SECRETS = /^(change[-_ ]?me|secret|password|forma|test|dev)/i;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === 'production';
  const cookieSecure = e.COOKIE_SECURE ?? isProd;

  if (isProd) {
    const problems: string[] = [];
    if (!cookieSecure) problems.push('COOKIE_SECURE must be true in production');
    if (WEAK_SECRETS.test(e.SESSION_SECRET)) problems.push('SESSION_SECRET looks like a placeholder');
    if (!e.APP_BASE_URL.startsWith('https://')) problems.push('APP_BASE_URL must be https:// in production');
    if (e.AI_ALLOW_PRIVATE_BASE_URLS) problems.push('AI_ALLOW_PRIVATE_BASE_URLS must be false in production unless you run your own model server');
    if (e.DB_SET_ROLE) problems.push('DB_SET_ROLE is for development and tests only; connect as the forma_app login role instead');
    if (new URL(e.WHATSAPP_GRAPH_BASE_URL).origin !== 'https://graph.facebook.com') problems.push('WHATSAPP_GRAPH_BASE_URL must be https://graph.facebook.com in production');
    if (problems.length) throw new Error(`Unsafe production configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }

  const origins = (e.ALLOWED_ORIGINS ? e.ALLOWED_ORIGINS.split(',') : [e.APP_BASE_URL])
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => new URL(o).origin);

  return {
    nodeEnv: e.NODE_ENV,
    isProd,
    isTest: e.NODE_ENV === 'test',
    port: e.PORT,
    appBaseUrl: e.APP_BASE_URL.replace(/\/$/, ''),
    allowedOrigins: [...new Set(origins)],
    trustProxy: e.TRUST_PROXY,
    databaseUrl: e.DATABASE_URL,
    dbPoolMax: e.DB_POOL_MAX,
    dbSetRole: e.DB_SET_ROLE,
    redisUrl: e.REDIS_URL,
    sessionSecret: e.SESSION_SECRET,
    encryptionKey: Buffer.from(e.APP_ENCRYPTION_KEY, 'base64'),
    cookieSecure,
    sessionAbsoluteMs: e.SESSION_ABSOLUTE_DAYS * 86_400_000,
    sessionIdleMs: e.SESSION_IDLE_HOURS * 3_600_000,
    loginMaxFailures: e.LOGIN_MAX_FAILURES,
    loginLockMs: e.LOGIN_LOCK_MINUTES * 60_000,
    rateLimit: { enabled: e.RATE_LIMIT_ENABLED, apiPerMin: e.RATE_LIMIT_API_PER_MIN, loginPer15Min: e.RATE_LIMIT_LOGIN_PER_15MIN },
    simulatorEnabled: e.SIMULATOR_ENABLED ?? !isProd,
    ai: {
      allowPrivateBaseUrls: e.AI_ALLOW_PRIVATE_BASE_URLS,
      requestTimeoutMs: e.AI_REQUEST_TIMEOUT_MS,
      defaultBatchWindowSeconds: e.AI_BATCH_WINDOW_DEFAULT_SECONDS,
    },
    whatsapp: { graphBaseUrl: e.WHATSAPP_GRAPH_BASE_URL.replace(/\/$/, ''), requestTimeoutMs: e.WHATSAPP_REQUEST_TIMEOUT_MS },
    storage: {
      driver: e.STORAGE_DRIVER,
      localDir: e.STORAGE_LOCAL_DIR,
      urlTtlSeconds: e.MEDIA_URL_TTL_SECONDS,
      s3: {
        endpoint: e.S3_ENDPOINT,
        region: e.S3_REGION,
        bucket: e.S3_BUCKET,
        accessKeyId: e.S3_ACCESS_KEY_ID,
        secretAccessKey: e.S3_SECRET_ACCESS_KEY,
        forcePathStyle: e.S3_FORCE_PATH_STYLE,
      },
    },
    logLevel: e.LOG_LEVEL,
  };
}
