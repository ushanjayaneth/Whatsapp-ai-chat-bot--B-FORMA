import { Controller, Get, HttpException, Inject } from '@nestjs/common';
import type { MetaDto } from '@forma/shared';
import { Public } from '../common/decorators';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const VERSION = '0.1.0';

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Liveness and dependency check for load balancers and Docker. Reveals nothing beyond up/down. */
  @Public()
  @Get('health')
  async health(): Promise<{ status: 'ok'; time: string }> {
    const [db, redis] = await Promise.all([this.prisma.ping(), this.redis.ping()]);
    if (!db || !redis) throw new HttpException({ statusCode: 503, error: 'unavailable', message: 'A required service is not reachable' }, 503);
    return { status: 'ok', time: new Date().toISOString() };
  }

  /** Public so the sign-in page can show the "simulated" banner. */
  @Public()
  @Get('meta')
  meta(): MetaDto {
    return { appName: 'FORMA AI Sales', version: VERSION, environment: this.env.nodeEnv, simulatorEnabled: this.env.simulatorEnabled };
  }
}
