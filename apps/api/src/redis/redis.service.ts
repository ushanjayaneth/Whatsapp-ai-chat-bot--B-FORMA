import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { Redis, type RedisOptions } from 'ioredis';
import { ENV, type Env } from '../config/env';

@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly log = new Logger('Redis');
  private lastErrorLoggedAt = 0;
  private readonly extra: Redis[] = [];
  /** General-purpose connection (rate limits, small caches). */
  readonly client: Redis;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.client = this.open({ maxRetriesPerRequest: 2 });
  }

  /**
   * A dedicated connection. BullMQ needs its own connections with `maxRetriesPerRequest: null`; every Queue and
   * Worker should get one from here so they are all closed on shutdown.
   */
  connection(options: RedisOptions = {}): Redis {
    return this.open(options);
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([this.client, ...this.extra].map((c) => c.quit().catch(() => c.disconnect())));
  }

  private open(options: RedisOptions): Redis {
    const redis = new Redis(this.env.redisUrl, {
      retryStrategy: (times) => Math.min(times * 200, 2000),
      ...options,
    });
    // An unhandled 'error' event would crash the process; log it (at most every 10 s) and let ioredis reconnect.
    redis.on('error', (err) => {
      const now = Date.now();
      if (now - this.lastErrorLoggedAt > 10_000) {
        this.lastErrorLoggedAt = now;
        this.log.error(`Redis connection problem: ${err.message}`);
      }
    });
    if (redis !== this.client) this.extra.push(redis);
    return redis;
  }
}
