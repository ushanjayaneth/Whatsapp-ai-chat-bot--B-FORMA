import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Env } from '../config/env';
import type { RateLimitService } from '../common/rate-limit.service';
import { SESSION_COOKIE } from './session.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Gives every request an id (kept if the proxy sent a sane one) and echoes it in the response and in error bodies. */
export function requestId(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming && REQUEST_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', req.requestId);
    next();
  };
}

function reject(req: Request, res: Response, message: string): void {
  res.status(403).json({ statusCode: 403, error: 'forbidden', message, requestId: req.requestId });
}

/**
 * Cross-site request forgery, second layer (the first is the per-session CSRF token): browsers always send an Origin
 * header on cross-site POST/PUT/PATCH/DELETE, so a request whose Origin is not one of ours is refused. A request that
 * carries a session cookie but no Origin at all is refused too. Webhooks come from Meta's servers, carry no cookie and
 * are authenticated by their signature instead.
 */
export function originCheck(env: Env): RequestHandler {
  const allowed = new Set(env.allowedOrigins);
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method) || req.path.startsWith('/api/webhooks/')) return next();
    const origin = req.get('origin');
    if (origin) {
      if (allowed.has(origin)) return next();
      return reject(req, res, 'This request came from a page that is not allowed to use FORMA');
    }
    const cookies = req.cookies as Record<string, unknown> | undefined;
    if (cookies?.[SESSION_COOKIE]) return reject(req, res, 'Missing Origin header');
    return next();
  };
}

/** Per-address request budget for the whole API (not for webhooks). Login has its own, stricter limits. */
export function apiRateLimit(env: Env, limiter: RateLimitService): RequestHandler {
  return (req, res, next) => {
    if (!env.rateLimit.enabled || req.path.startsWith('/api/webhooks/') || req.path === '/api/health') return next();
    limiter
      .hit(`api:${req.ip ?? 'unknown'}`, env.rateLimit.apiPerMin, 60)
      .then((r) => {
        if (r.allowed) return next();
        res.setHeader('retry-after', String(r.retryAfterSeconds));
        res.status(429).json({
          statusCode: 429,
          error: 'rate_limited',
          message: 'Too many requests. Please slow down for a moment.',
          requestId: req.requestId,
        });
      })
      .catch(next);
  };
}
