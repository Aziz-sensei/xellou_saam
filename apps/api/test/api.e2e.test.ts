import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('API (base et Redis réels)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, []);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/health : base et Redis disponibles', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      checks: { database: { status: 'up' }, redis: { status: 'up' } },
    });
  });

  it('GET /api/v1/meta/rules : règles partagées avec le Web', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/meta/rules').expect(200);
    expect(res.body.health.feverTempC).toBe(39.5);
    expect(res.body.pricingTiers).toHaveLength(4);
  });

  it('route inconnue : 404 au format problem+json', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nexiste-pas').expect(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 404, code: 'not_found' });
  });

  it('le seed a créé la ferme de démonstration et ses mesures (hypertable)', async () => {
    const prisma = app.get(PrismaService);
    expect(await prisma.animal.count({ where: { farm: { name: 'Ferme Keur Moussa' } } })).toBe(14);
    const ht = await prisma.$queryRaw<{ hypertable: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = 'telemetry') AS hypertable`;
    expect(ht[0]?.hypertable).toBe(true);
    const near = await prisma.$queryRaw<{ inside: number }[]>`
      SELECT COUNT(*)::int AS inside FROM vets v JOIN farms f ON ST_DWithin(v.location, f.location, 25000)`;
    expect(near[0]?.inside).toBe(4);
  });
});
