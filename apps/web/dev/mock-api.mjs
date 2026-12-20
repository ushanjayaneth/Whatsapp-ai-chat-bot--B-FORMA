/**
 * SIMULATED development mock API for apps/web when redis-server is not available.
 * Never use in production. Provides only /api/auth/* and /api/health for Step 1 testing.
 */
import crypto from 'node:crypto';
import http from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT || 4000);
const SESSION_COOKIE = 'forma_sid';
const DEMO_PASS = 'Forma-Demo-2026!';

const users = new Map([
  [
    'support@lankathreads.demo',
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Nadeesha Support (Simulated)',
      email: 'support@lankathreads.demo',
      role: 'CUSTOMER_SUPPORT',
      tenantId: '00000000-0000-4000-8000-000000000010',
      locale: 'en',
      mfaEnabled: false,
      mfaSetupRequired: false,
      status: 'ACTIVE',
      permissions: [
        'dashboard:view',
        'products:read',
        'inventory:read',
        'customers:read',
        'customers:write',
        'conversations:read',
        'conversations:reply',
        'conversations:handover',
        'orders:read',
        'returns:manage',
      ],
    },
  ],
  [
    'owner@lankathreads.demo',
    {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Kasun Owner (Simulated)',
      email: 'owner@lankathreads.demo',
      role: 'BUSINESS_OWNER',
      tenantId: '00000000-0000-4000-8000-000000000010',
      locale: 'en',
      mfaEnabled: true,
      mfaSetupRequired: false,
      status: 'ACTIVE',
      permissions: [
        'dashboard:view',
        'products:read',
        'products:write',
        'inventory:read',
        'inventory:adjust',
        'customers:read',
        'customers:write',
        'conversations:read',
        'conversations:reply',
        'conversations:handover',
        'conversations:simulate',
        'ai:configure',
        'whatsapp:configure',
        'staff:manage',
        'settings:manage',
        'audit:read',
      ],
    },
  ],
]);

const tenant = {
  id: '00000000-0000-4000-8000-000000000010',
  name: 'Lanka Threads (Simulated)',
  slug: 'lanka-threads',
  timezone: 'Asia/Colombo',
  currency: 'LKR',
  defaultLocale: 'en',
};

const sessions = new Map();
const failures = new Map();

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(data));
}

function buildMe(user, csrfToken) {
  const now = new Date().toISOString();
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
      locale: user.locale,
      mfaEnabled: user.mfaEnabled,
      status: user.status,
      lastLoginAt: now,
      createdAt: now,
    },
    tenant,
    permissions: user.permissions,
    csrfToken,
    mfaSetupRequired: user.mfaSetupRequired,
    simulatorEnabled: true,
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[SESSION_COOKIE];
  const session = sid ? sessions.get(sid) : null;

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, simulated: true });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    const body = await readJson(req);
    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');
    const count = failures.get(email) || 0;
    if (count >= 5) {
      return sendJson(res, 423, {
        statusCode: 423,
        error: 'locked',
        message: 'Too many failed attempts. Try again in 15 minutes. (simulated)',
      });
    }
    const user = users.get(email);
    if (!user || password !== DEMO_PASS) {
      failures.set(email, count + 1);
      return sendJson(res, 401, {
        statusCode: 401,
        error: 'unauthorized',
        message: 'Invalid email or password.',
      });
    }
    failures.delete(email);
    const token = crypto.randomBytes(24).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    sessions.set(token, {
      id: crypto.randomUUID(),
      email: user.email,
      csrfToken,
      mfaPending: user.mfaEnabled,
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      ip: req.socket.remoteAddress || '127.0.0.1',
      userAgent: req.headers['user-agent'] || 'Playwright',
    });
    const cookie = `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax`;
    if (user.mfaEnabled) {
      return sendJson(res, 200, { status: 'mfa_required' }, { 'set-cookie': cookie });
    }
    return sendJson(res, 200, { status: 'ok', me: buildMe(user, csrfToken) }, { 'set-cookie': cookie });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/mfa/verify') {
    if (!session) return sendJson(res, 401, { statusCode: 401, error: 'unauthorized', message: 'Not signed in' });
    const body = await readJson(req);
    if (String(body.code || '').trim() !== '123456') {
      return sendJson(res, 401, { statusCode: 401, error: 'invalid_mfa', message: 'Invalid verification code' });
    }
    session.mfaPending = false;
    const user = users.get(session.email);
    return sendJson(res, 200, { status: 'ok', me: buildMe(user, session.csrfToken) });
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    if (sid) sessions.delete(sid);
    res.writeHead(204, { 'set-cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0` });
    return res.end();
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    if (!session) return sendJson(res, 401, { statusCode: 401, error: 'unauthorized', message: 'Not signed in' });
    if (session.mfaPending) {
      return sendJson(res, 403, { statusCode: 403, error: 'mfa_required', message: 'MFA verification required' });
    }
    const user = users.get(session.email);
    return sendJson(res, 200, buildMe(user, session.csrfToken));
  }

  if (req.method === 'PATCH' && url.pathname === '/api/auth/profile') {
    if (!session || session.mfaPending) {
      return sendJson(res, 401, { statusCode: 401, error: 'unauthorized', message: 'Not signed in' });
    }
    const body = await readJson(req);
    const user = users.get(session.email);
    if (body.name) user.name = String(body.name);
    if (body.locale === 'en' || body.locale === 'si') user.locale = body.locale;
    return sendJson(res, 200, buildMe(user, session.csrfToken));
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/sessions') {
    if (!session || session.mfaPending) {
      return sendJson(res, 401, { statusCode: 401, error: 'unauthorized', message: 'Not signed in' });
    }
    const list = [...sessions.entries()]
      .filter(([, s]) => s.email === session.email)
      .map(([tok, s]) => ({
        id: s.id,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        expiresAt: s.expiresAt,
        ip: s.ip,
        userAgent: s.userAgent,
        current: tok === sid,
      }));
    return sendJson(res, 200, list);
  }

  return sendJson(res, 404, { statusCode: 404, error: 'not_found', message: `Not found: ${url.pathname}` });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[SIMULATED] Mock API listening on http://127.0.0.1:${PORT}`);
});
