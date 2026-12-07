import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import { TokensService } from '../src/auth/tokens.service.js';
import { DEV_SECRETS } from '../src/config/env.js';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const KEY = process.env.INGEST_KEY ?? DEV_SECRETS.INGEST_KEY;
const PREFIX = 'XS-96';
const started = new Date();
const createdAnimals: string[] = [];
const createdZones: string[] = [];

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

let moussa: string;
let awa: string;
let admin: string;
let farmId: string;
let pasture: { id: string; center: { lat: number; lng: number }; radiusM: number };
const C = { lat: 14.7756, lng: -17.1102 };
const east = (m: number) => ({ lat: C.lat, lng: C.lng + m / (111_320 * Math.cos((C.lat * Math.PI) / 180)) });

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  farmId = (await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Keur Moussa' } })).id;
});

afterAll(async () => {
  if (prisma) {
    const devices = await prisma.device.findMany({ where: { serial: { startsWith: PREFIX } }, select: { id: true } });
    const ids = devices.map((d) => d.id);
    // Notifications produites par ces alertes (lot 6).
    await prisma.notification.deleteMany({
      where: { alertId: { in: (await prisma.alert.findMany({ where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] }, select: { id: true } })).map((a) => a.id) } },
    });
    await prisma.alert.deleteMany({ where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] } });
    await prisma.telemetry.deleteMany({ where: { deviceId: { in: ids } } });
    await prisma.deviceAssignment.deleteMany({ where: { deviceId: { in: ids } } });
    // Commandes créées par ces tests (zones synchronisées, lumières) : la base revient à l'état du seed.
    await prisma.deviceCommand.deleteMany({ where: { createdAt: { gte: started } } });
    await prisma.device.deleteMany({ where: { id: { in: ids } } });
    await prisma.animal.deleteMany({ where: { id: { in: createdAnimals } } });
    await prisma.zone.deleteMany({ where: { id: { in: createdZones } } });
    if (pasture) {
      // Le pâturage du seed retrouve sa taille.
      await http()
        .patch(`/api/v1/zones/${pasture.id}`)
        .set(bearer(admin))
        .send({ shape: 'circle', center: pasture.center, radiusM: pasture.radiusM });
      await prisma.deviceCommand.deleteMany({ where: { createdAt: { gte: started } } });
    }
  }
  await app?.close();
});

describe('carte de la ferme', () => {
  it('pâturage, zone interdite, bêtes avec dernière position et lieu en mots', async () => {
    const res = await http().get(`/api/v1/farms/${farmId}/map`).set(bearer(moussa)).expect(200);
    expect(res.body.farm.center.lat).toBeCloseTo(C.lat, 3);
    const kinds = res.body.zones.map((z: { kind: string }) => z.kind).sort();
    expect(kinds).toEqual(['allowed', 'forbidden']);
    const allowed = res.body.zones.find((z: { kind: string }) => z.kind === 'allowed');
    expect(allowed).toMatchObject({ shape: 'circle', radiusM: 400 });
    pasture = { id: allowed.id, center: allowed.center, radiusM: 400 };
    const forbidden = res.body.zones.find((z: { kind: string }) => z.kind === 'forbidden');
    expect(forbidden.ring).toHaveLength(4);
    expect(res.body.animals.length).toBeGreaterThanOrEqual(14);
    const byName = Object.fromEntries(res.body.animals.map((a: { name: string }) => [a.name, a]));
    expect(byName.Bamba.place).toMatchObject({ kind: 'outside' });
    expect(byName.Bamba.place.distanceM).toBeGreaterThan(1000);
    expect(['inside', 'near']).toContain(byName.Teranga.place.kind);
    expect(byName.Teranga.position.lat).toBeTypeOf('number');
    expect(res.body.canAdjustZones).toBe(true);
    expect(res.body.canEditZones).toBe(false);
  });

  it('carte invisible pour un autre éleveur', async () => {
    await http().get(`/api/v1/farms/${farmId}/map`).set(bearer(awa)).expect(404);
  });

  it('la fiche de la bête dit où elle est', async () => {
    const bamba = await prisma.animal.findFirstOrThrow({ where: { name: 'Bamba' } });
    const res = await http().get(`/api/v1/animals/${bamba.id}`).set(bearer(moussa)).expect(200);
    expect(res.body.place.kind).toBe('outside');
    expect(res.body.position.ts).toBeTruthy();
  });

  it('trajet des dernières 24 h, une position toutes les 10 min', async () => {
    const t = await prisma.animal.findFirstOrThrow({ where: { name: 'Teranga' } });
    const res = await http().get(`/api/v1/animals/${t.id}/track`).set(bearer(moussa)).expect(200);
    expect(res.body.hours).toBe(24);
    expect(res.body.points.length).toBeGreaterThanOrEqual(40);
    await http().get(`/api/v1/animals/${t.id}/track`).set(bearer(awa)).expect(404);
  });
});

describe('zones (RG-09)', () => {
  it('l’équipe dessine un polygone ; les colliers de la ferme reçoivent les nouvelles zones', async () => {
    const ring = [east(-900), { lat: C.lat + 0.004, lng: east(-900).lng }, { lat: C.lat + 0.004, lng: east(-600).lng }];
    const res = await http()
      .post(`/api/v1/farms/${farmId}/zones`)
      .set(bearer(admin))
      .send({ name: 'Mare', kind: 'forbidden', shape: 'polygon', ring })
      .expect(201);
    createdZones.push(res.body.id);
    expect(res.body).toMatchObject({ name: 'Mare', kind: 'forbidden', shape: 'polygon' });
    expect(res.body.ring).toHaveLength(3);
    const sync = await prisma.deviceCommand.count({
      where: { type: 'sync_zones', status: 'pending', createdAt: { gte: started } },
    });
    expect(sync).toBeGreaterThanOrEqual(13);
  });

  it('cercle avec rayon proposé ; formes invalides refusées', async () => {
    const res = await http()
      .post(`/api/v1/farms/${farmId}/zones`)
      .set(bearer(admin))
      .send({ name: 'Parc de nuit', kind: 'allowed', shape: 'circle', center: east(-300), radiusM: 50 })
      .expect(201);
    createdZones.push(res.body.id);
    expect(res.body.radiusM).toBe(50);
    // Contour qui se croise (« nœud papillon »).
    const bow = [east(0), { lat: C.lat + 0.003, lng: east(300).lng }, east(300), { lat: C.lat + 0.003, lng: east(0).lng }];
    const bad = await http()
      .post(`/api/v1/farms/${farmId}/zones`)
      .set(bearer(admin))
      .send({ name: 'Nœud', kind: 'allowed', shape: 'polygon', ring: bow })
      .expect(400);
    expect(bad.body.code).toBe('zone_invalid');
    await http()
      .post(`/api/v1/farms/${farmId}/zones`)
      .set(bearer(admin))
      .send({ name: 'Minuscule', kind: 'allowed', shape: 'circle', center: C, radiusM: 5 })
      .expect(400);
  });

  it('l’éleveur ne dessine pas de zone et ne touche pas aux zones interdites', async () => {
    await http()
      .post(`/api/v1/farms/${farmId}/zones`)
      .set(bearer(moussa))
      .send({ name: 'X', kind: 'allowed', shape: 'circle', center: C, radiusM: 100 })
      .expect(403);
    const map = await http().get(`/api/v1/farms/${farmId}/map`).set(bearer(moussa)).expect(200);
    const forbidden = map.body.zones.find((z: { kind: string; name: string }) => z.kind === 'forbidden');
    await http().post(`/api/v1/zones/${forbidden.id}/adjust`).set(bearer(moussa)).send({ scale: 2 }).expect(403);
    await http().delete(`/api/v1/zones/${forbidden.id}`).set(bearer(moussa)).expect(403);
  });

  it('l’éleveur agrandit et déplace son pâturage, sans pouvoir le réduire', async () => {
    const big = await http()
      .post(`/api/v1/zones/${pasture.id}/adjust`)
      .set(bearer(moussa))
      .send({ scale: 1.5 })
      .expect(200);
    expect(big.body.radiusM).toBe(600);
    await http().post(`/api/v1/zones/${pasture.id}/adjust`).set(bearer(moussa)).send({ scale: 0.5 }).expect(400);
    const moved = await http()
      .post(`/api/v1/zones/${pasture.id}/adjust`)
      .set(bearer(moussa))
      .send({ center: east(100) })
      .expect(200);
    expect(moved.body.center.lng).toBeCloseTo(east(100).lng, 4);
    expect(moved.body.radiusM).toBe(600);
    await http().post(`/api/v1/zones/${pasture.id}/adjust`).set(bearer(awa)).send({ scale: 2 }).expect(404);
    const log = await prisma.auditLog.count({ where: { entity: 'zone', entityId: pasture.id, action: 'zone.adjusted' } });
    expect(log).toBeGreaterThanOrEqual(2);
  });
});

describe('sortie de pâturage (RG-10)', () => {
  it('alerte après 2 positions dehors, close quand la bête revient', async () => {
    const animal = await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: 'Fugueuse', species: 'caprin', breed: 'Djallonké', sex: 'female' })
      .expect(201);
    createdAnimals.push(animal.body.id);
    const dev = await http()
      .post('/api/v1/devices')
      .set(bearer(admin))
      .send({ serial: `${PREFIX}01`, firmware: '1.4.2' })
      .expect(201);
    await http()
      .post(`/api/v1/devices/${dev.body.id}/assign`)
      .set(bearer(admin))
      .send({ animalId: animal.body.id })
      .expect(200);
    const up = (min: number, p: { lat: number; lng: number }) =>
      http()
        .post('/api/v1/ingest/uplinks')
        .set('X-Ingest-Key', KEY)
        .send({ serial: `${PREFIX}01`, samples: [{ ts: ago(min), ...p, tempC: 39, activity: 60 }] })
        .expect(200);

    const far = east(2500);
    expect((await up(3, far)).body.raised).toEqual([]); // une seule position : on attend confirmation
    expect((await up(2, far)).body.raised).toEqual(['geofence_exit']);
    const alert = await prisma.alert.findFirstOrThrow({ where: { animalId: animal.body.id, type: 'geofence_exit' } });
    expect(alert.details).toMatchObject({ forbidden: false });
    expect((alert.details as { distanceKm: number }).distanceKm).toBeGreaterThan(1.5);
    expect((await up(1.5, far)).body.raised).toEqual([]); // pas de doublon

    const detail = await http().get(`/api/v1/animals/${animal.body.id}`).set(bearer(moussa)).expect(200);
    expect(detail.body.status).toBe('alert');
    expect(detail.body.place.kind).toBe('outside');

    await up(1, east(150));
    const closed = await prisma.alert.findUniqueOrThrow({ where: { id: alert.id } });
    expect(closed.status).toBe('resolved');
  });

  it('entrée dans une zone interdite : alerte marquée « interdite »', async () => {
    const forbidden = (await http().get(`/api/v1/farms/${farmId}/map`).set(bearer(moussa))).body.zones.find(
      (z: { kind: string; name: string }) => z.name === 'Champ de mil du voisin',
    );
    const inside = {
      lat: forbidden.ring.reduce((s: number, p: { lat: number }) => s + p.lat, 0) / forbidden.ring.length,
      lng: forbidden.ring.reduce((s: number, p: { lng: number }) => s + p.lng, 0) / forbidden.ring.length,
    };
    const up = (min: number) =>
      http()
        .post('/api/v1/ingest/uplinks')
        .set('X-Ingest-Key', KEY)
        .send({ serial: `${PREFIX}01`, samples: [{ ts: ago(min), ...inside }] })
        .expect(200);
    await up(0.8);
    const res = await up(0.5);
    expect(res.body.raised).toEqual(['geofence_exit']);
    const alert = await prisma.alert.findFirstOrThrow({
      where: { deviceId: (await prisma.device.findFirstOrThrow({ where: { serial: `${PREFIX}01` } })).id, status: 'new', type: 'geofence_exit' },
    });
    expect(alert.details).toMatchObject({ forbidden: true, zoneName: 'Champ de mil du voisin' });
  });
});

describe('toutes les lumières', () => {
  it('l’éleveur allume les lumières de tous ses colliers en un geste', async () => {
    const res = await http()
      .post(`/api/v1/farms/${farmId}/collars/commands`)
      .set(bearer(moussa))
      .send({ type: 'led_on' })
      .expect(201);
    expect(res.body.collars).toBeGreaterThanOrEqual(14);
    expect(res.body.queued).toBe(res.body.collars);
    const again = await http()
      .post(`/api/v1/farms/${farmId}/collars/commands`)
      .set(bearer(moussa))
      .send({ type: 'led_on' })
      .expect(201);
    expect(again.body.queued).toBe(0); // double appui : rien en double
    await http().post(`/api/v1/farms/${farmId}/collars/commands`).set(bearer(awa)).send({ type: 'led_on' }).expect(404);
  });
});
