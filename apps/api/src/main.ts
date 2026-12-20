import 'reflect-metadata';
import './config/load-env';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { AppLogger } from './common/logger';
import { ENV, type Env } from './config/env';

async function main(): Promise<void> {
  // `rawBody` keeps the exact bytes of each request: WhatsApp webhook signatures are computed over them.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, bufferLogs: true });
  const logger = app.get(AppLogger);
  app.useLogger(logger);
  const env = app.get<Env>(ENV);
  configureApp(app, env);
  await app.listen(env.port, '0.0.0.0');
  logger.log(`FORMA API listening on port ${env.port} (${env.nodeEnv})`);
}

main().catch((err: unknown) => {
  // Configuration mistakes (missing secrets, unsafe production settings) end up here with a readable message.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
