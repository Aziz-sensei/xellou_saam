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
  const get = <K extends keyof Env>(k: K) => config.get(k, { infer: true });
  const origins = get('CORS_ORIGINS')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  configureApp(app, origins, {
    docs: get('API_DOCS'),
    trustProxy: get('TRUST_PROXY') ? 1 : 0,
    rateLimitPerMin: get('NODE_ENV') === 'test' ? undefined : get('RATE_LIMIT_PER_MIN'),
  });
  const port = get('PORT');
  const host = get('HOST');
  await app.listen(port, host);
  Logger.log(
    `API prête (${get('APP_ENV')}) : http://${host}:${port}/api/v1` +
      (get('API_DOCS') ? ` — documentation : http://${host}:${port}/api/docs` : ''),
    'Bootstrap',
  );
}

void bootstrap();
