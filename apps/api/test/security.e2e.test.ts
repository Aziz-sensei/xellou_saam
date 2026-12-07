import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { RedisService } from '../src/redis/redis.service.js';

/** Lot 10 : en‑têtes de sécurité, limite globale par adresse IP, proxy de confiance, mode de la plateforme. */
let app: INestApplication;
const http = () => request(app.getHttpServer());
const LIMIT = 5;
const IPS = ['203.0.113.10', '203.0.113.11'];

async function resetCounters() {
  const redis = app.get(RedisService).client;
  await redis.del(...IPS.map((ip) => `rl:ip:${ip}`));
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app, [], { trustProxy: 1, rateLimitPerMin: LIMIT, docs: false });
  await app.init();
  await resetCounters();
});

afterAll(async () => {
  await resetCounters();
  await app.close();
});

describe('sécurité de l’API en ligne', () => {
  it('en‑têtes de sécurité, pas de X-Powered-By, rien en cache', async () => {
    const r = await http().get('/api/v1/meta/rules').set('X-Forwarded-For', IPS[0]!).expect(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-powered-by']).toBeUndefined();
  });

  it('au‑delà de la limite par minute : 429 au format problem+json, avec Retry-After', async () => {
    await resetCounters();
    for (let i = 0; i < LIMIT; i++) {
      await http().get('/api/v1/meta/rules').set('X-Forwarded-For', IPS[0]!).expect(200);
    }
    const r = await http().get('/api/v1/meta/rules').set('X-Forwarded-For', IPS[0]!).expect(429);
    expect(r.headers['content-type']).toContain('application/problem+json');
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(JSON.parse(r.text)).toMatchObject({ status: 429, code: 'too_many_requests' });
    // Adresse réelle lue derrière le proxy : un autre visiteur n'est pas bloqué.
    await http().get('/api/v1/meta/rules').set('X-Forwarded-For', IPS[1]!).expect(200);
  });

  it('la sonde de santé et la réception des colliers ne sont jamais limitées', async () => {
    for (let i = 0; i < 3; i++) {
      await http().get('/api/v1/health').set('X-Forwarded-For', IPS[0]!).expect(200);
    }
    const ingest = await http().post('/api/v1/ingest/uplinks').set('X-Forwarded-For', IPS[0]!).send({});
    expect(ingest.status).toBe(401); // clé de collier absente : refusé par la clé, pas par la limite
  });

  it('documentation coupée quand demandé ; mode de la plateforme public', async () => {
    await resetCounters();
    await http().get('/api/docs').set('X-Forwarded-For', IPS[1]!).expect(404);
    const r = await http().get('/api/v1/meta/env').set('X-Forwarded-For', IPS[1]!).expect(200);
    expect(r.body).toMatchObject({ appEnv: 'local', demo: true, smsSimulated: true, paymentSandbox: true });
  });
});
