import { Global, Module } from '@nestjs/common';
import { ENV, parseEnv } from '../config/env';
import { CryptoService } from './crypto.service';
import { AppLogger } from './logger';
import { RateLimitService } from './rate-limit.service';

/** Configuration, logging, crypto and rate limiting: available everywhere without importing. */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => parseEnv() }, CryptoService, AppLogger, RateLimitService],
  exports: [ENV, CryptoService, AppLogger, RateLimitService],
})
export class CommonModule {}
