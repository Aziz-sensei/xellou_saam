import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './setup.js';
import type { Env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true }); // corps brut : signature des paiements
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const origins = config
    .get('CORS_ORIGINS', { infer: true })
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  configureApp(app, origins);
  const port = config.get('PORT', { infer: true });
  await app.listen(port, '127.0.0.1');
  Logger.log(
    `API prête : http://127.0.0.1:${port}/api/v1 — documentation : http://127.0.0.1:${port}/api/docs`,
    'Bootstrap',
  );
}

void bootstrap();
