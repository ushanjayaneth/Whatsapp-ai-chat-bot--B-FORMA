import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { RedisService } from '../redis/redis.service';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Fixed-window counters in Redis. `failOpen: true` (default) lets traffic through when Redis is unreachable, which is
 * right for the general API limit. Login protection passes `failOpen: false`: better to refuse than to allow
 * unlimited password guesses.
 */
@Injectable()
export class RateLimitService {
  private readonly log = new Logger('RateLimit');

  constructor(
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Counts one hit and reports whether the caller is still within `limit` per `windowSeconds`. */
  async hit(key: string, limit: number, windowSeconds: number, options: { failOpen?: boolean } = {}): Promise<RateLimitResult> {
    if (!this.env.rateLimit.enabled) return { allowed: true, count: 0, remaining: limit, retryAfterSeconds: 0 };
    const k = `rl:${key}`;
    try {
      const res = await this.redis.client.multi().incr(k).expire(k, windowSeconds, 'NX').pttl(k).exec();
      const count = Number(res?.[0]?.[1] ?? 0);
      const pttl = Number(res?.[2]?.[1] ?? windowSeconds * 1000);
      return {
        allowed: count <= limit,
        count,
        remaining: Math.max(0, limit - count),
        retryAfterSeconds: Math.max(1, Math.ceil((pttl > 0 ? pttl : windowSeconds * 1000) / 1000)),
      };
    } catch (err) {
      return this.unavailable(err, options.failOpen ?? true, limit);
    }
  }

  /** True when `key` has already reached `limit`, without counting a new hit. */
  async isBlocked(key: string, limit: number, options: { failOpen?: boolean } = {}): Promise<boolean> {
    if (!this.env.rateLimit.enabled) return false;
    try {
      const value = await this.redis.client.get(`rl:${key}`);
      return Number(value ?? 0) >= limit;
    } catch (err) {
      return !this.unavailable(err, options.failOpen ?? true, limit).allowed;
    }
  }

  async reset(key: string): Promise<void> {
    try {
      await this.redis.client.del(`rl:${key}`);
    } catch {
      // Nothing to reset when Redis is down.
    }
  }

  private unavailable(err: unknown, failOpen: boolean, limit: number): RateLimitResult {
    this.log.warn(`Rate limiter could not reach Redis: ${err instanceof Error ? err.message : String(err)}`);
    if (!failOpen) throw new ServiceUnavailableException('Sign-in is temporarily unavailable. Please try again in a minute.');
    return { allowed: true, count: 0, remaining: limit, retryAfterSeconds: 0 };
  }
}
