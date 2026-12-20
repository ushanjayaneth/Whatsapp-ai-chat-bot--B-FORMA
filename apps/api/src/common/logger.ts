import { Injectable, Inject, type LoggerService } from '@nestjs/common';
import pino, { type Logger } from 'pino';
import { ENV, type Env } from '../config/env';

/** Never write credentials, cookies or personal secrets to logs. Bodies are not logged at all. */
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.apiKey',
  '*.token',
  '*.secret',
  '*.credentials',
  '*.credentialsEnc',
];

export function createPino(level: string): Logger {
  return pino({ level, redact: { paths: REDACT_PATHS, censor: '[redacted]' }, base: { app: 'forma-api' } });
}

@Injectable()
export class AppLogger implements LoggerService {
  readonly pino: Logger;

  constructor(@Inject(ENV) env: Env) {
    this.pino = createPino(env.isTest ? 'silent' : env.logLevel);
  }

  log(message: unknown, ...rest: unknown[]) {
    this.pino.info({ ctx: this.ctx(rest) }, this.text(message));
  }
  error(message: unknown, ...rest: unknown[]) {
    const [trace] = rest;
    this.pino.error({ ctx: this.ctx(rest), trace: typeof trace === 'string' && trace.includes('\n') ? trace : undefined }, this.text(message));
  }
  warn(message: unknown, ...rest: unknown[]) {
    this.pino.warn({ ctx: this.ctx(rest) }, this.text(message));
  }
  debug(message: unknown, ...rest: unknown[]) {
    this.pino.debug({ ctx: this.ctx(rest) }, this.text(message));
  }
  verbose(message: unknown, ...rest: unknown[]) {
    this.pino.trace({ ctx: this.ctx(rest) }, this.text(message));
  }

  private text(m: unknown): string {
    return typeof m === 'string' ? m : JSON.stringify(m);
  }
  private ctx(rest: unknown[]): string | undefined {
    const last = rest[rest.length - 1];
    return typeof last === 'string' && !last.includes('\n') ? last : undefined;
  }
}
