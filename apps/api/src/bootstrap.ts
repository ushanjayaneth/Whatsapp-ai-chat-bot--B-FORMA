import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { Request } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { apiRateLimit, originCheck, requestId } from './auth/request-security';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { AppLogger } from './common/logger';
import { RateLimitService } from './common/rate-limit.service';
import type { Env } from './config/env';
import { FormaIoAdapter } from './realtime/io-adapter';

/**
 * Everything that wraps the Nest application: security headers, cookies, request ids, CORS, CSRF origin check,
 * rate limiting, the `/api` prefix, error shape and the WebSocket adapter. Shared by `main.ts` and the tests so the
 * tests exercise the real pipeline.
 */
export function configureApp(app: NestExpressApplication, env: Env): void {
  const logger = app.get(AppLogger);

  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');
  app.enableCors({
    origin: env.allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['content-type', 'x-csrf-token', 'x-request-id'],
    exposedHeaders: ['x-request-id', 'retry-after'],
    maxAge: 600,
  });
  // The API serves JSON only, so the strictest content security policy applies. HSTS is the proxy's job in
  // development and ours in production.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      strictTransportSecurity: env.isProd ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );
  app.use(cookieParser());
  app.use(requestId());
  app.use(
    pinoHttp({
      logger: logger.pino,
      genReqId: (req) => (req as Request).requestId,
      // Query strings can carry tokens (the webhook verify token), so only the path is logged.
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );
  app.use(originCheck(env));
  app.use(apiRateLimit(env, app.get(RateLimitService)));

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ApiExceptionFilter(logger));
  app.useBodyParser('json', { limit: '2mb' });
  app.useWebSocketAdapter(new FormaIoAdapter(app, env.allowedOrigins));
  app.enableShutdownHooks();
}
