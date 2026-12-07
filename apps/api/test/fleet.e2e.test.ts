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
import { OfflineWatcher } from '../src/fleet/offline.watcher.js';
import { DEV_SECRETS } from '../src/config/env.js';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const KEY = process.env.INGEST_KEY ?? DEV_SECRETS.INGEST_KEY;
const PREFIX = 'XS-97'; // colliers créés par ces tests (nettoyés à la fin)
const createdAnimals: string[] = [];
const FINANCE_EMAIL = 'finance-e2e@xellou.test';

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
let finance: string;
let serialN = 0;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  const fin = await prisma.user.create({
    data: { fullName: 'Finance E2E', email: FINANCE_EMAIL, role: 'finance' },
    select: { email: true },
  });
  finance = await tokenFor({ email: fin.email! });
});

async function cleanup() {
  const devices = await prisma.device.findMany({
    where: { serial: { startsWith: PREFIX } },
    select: { id: true },
  });
  const ids = devices.map((d) => d.id);
  // Notifications produites par ces alertes (lot 6).
  await prisma.notification.deleteMany({
    where: { alertId: { in: (await prisma.alert.findMany({ where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] }, select: { id: true } })).map((a) => a.id) } },
  });
  await prisma.alert.deleteMany({
    where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] },
  });
  await prisma.telemetry.deleteMany({ where: { deviceId: { in: ids } } });
  await prisma.deviceCommand.deleteMany({ where: { deviceId: { in: ids } } });
  await prisma.deviceAssignment.deleteMany({
    where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] },
  });
  await prisma.device.deleteMany({ where: { id: { in: ids } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'device', entityId: { in: ids } } });
  await prisma.animal.deleteMany({ where: { id: { in: createdAnimals } } });
  await prisma.session.deleteMany({ where: { user: { email: FINANCE_EMAIL } } });
  await prisma.user.deleteMany({ where: { email: FINANCE_EMAIL } });
}

afterAll(async () => {
  if (prisma) await cleanup();
  await app?.close();
});

/** Bête neuve de Moussa, avec un collier neuf posé dessus. */
async function collaredAnimal(name = 'Capteur') {
  const animal = await http()
    .post('/api/v1/animals')
    .set(bearer(moussa))
    .send({ name, species: 'ovin', breed: 'Ladoum', sex: 'female' })
    .expect(201);
  createdAnimals.push(animal.body.id);
  const device = await newDevice();
  await http()
    .post(`/api/v1/devices/${device.id}/assign`)
    .set(bearer(admin))
    .send({ animalId: animal.body.id })
    .expect(200);
  return { animalId: animal.body.id as string, deviceId: device.id, serial: device.serial };
}

async function newDevice() {
  serialN++;
  const serial = `${PREFIX}${String(serialN).padStart(2, '0')}`;
  const res = await http()
    .post('/api/v1/devices')
    .set(bearer(admin))
    .send({ serial, firmware: '1.4.2', radioId: `70B3D5E79700${String(serialN).padStart(4, '0')}` })
    .expect(201);
  return res.body as { id: string; serial: string; state: string; radioId: string };
}

const uplink = (body: object, key = KEY) =>
  http().post('/api/v1/ingest/uplinks').set('X-Ingest-Key', key).send(body);

describe('réception des messages de colliers', () => {
  it('refuse une clé absente ou fausse, avant même de lire le message', async () => {
    await http().post('/api/v1/ingest/uplinks').send({}).expect(401);
    const res = await uplink({ serial: 'XS-0131', samples: [] }, 'mauvaise-cle-mauvaise-cle');
    expect(res.status).toBe(401);
  });

  it('refuse un collier inconnu', async () => {
    const res = await uplink({ serial: 'XS-9999', samples: [] }).expect(404);
    expect(res.body.code).toBe('device_unknown');
  });

  it('garde les mesures plausibles, rejette les impossibles, met le collier à jour', async () => {
    const c = await collaredAnimal();
    const res = await uplink({
      serial: c.serial,
      samples: [
        { ts: ago(2), lat: 14.77, lng: -17.11, tempC: 38.9, activity: 40, batteryPct: 81, rssi: -92 },
        { ts: ago(1), lat: 14.771, lng: -17.111, tempC: 39.0, activity: 42, batteryPct: 80, rssi: -95 },
        { ts: ago(1.5), tempC: 52 },
        { ts: ago(0.5), lat: 0, lng: 0 },
      ],
    }).expect(200);
    expect(res.body.accepted).toBe(2);
    expect(res.body.rejected.map((r: { index: number }) => r.index)).toEqual([2, 3]);
    const d = await prisma.device.findUniqueOrThrow({ where: { id: c.deviceId } });
    expect(d.batteryPct).toBe(80);
    expect(d.rssi).toBe(-95);
    expect(Date.now() - d.lastSeenAt!.getTime()).toBeLessThan(90_000);
    const stored = await prisma.telemetry.count({ where: { deviceId: c.deviceId } });
    expect(stored).toBe(2);

    // Le même message répété par le réseau n'est pas compté deux fois.
    const ts = ago(3);
    await uplink({ serial: c.serial, samples: [{ ts, tempC: 39 }] }).expect(200);
    await uplink({ serial: c.serial, samples: [{ ts, tempC: 39 }] }).expect(200);
    expect(await prisma.telemetry.count({ where: { deviceId: c.deviceId } })).toBe(3);
  });

  it('identifie aussi le collier par son identifiant radio', async () => {
    const d = await newDevice();
    const res = await uplink({ radioId: d.radioId, samples: [{ ts: ago(1), tempC: 39 }] }).expect(200);
    expect(res.body.accepted).toBe(1);
    expect(res.body.raised).toEqual([]); // collier en stock : pas d'alerte
  });
});

describe('alertes produites par les colliers', () => {
  it('coupure de sangle : alerte critique avec position, une seule fois', async () => {
    const c = await collaredAnimal('Sangle');
    const ev = { type: 'strap_cut', ts: ago(1), lat: 14.78, lng: -17.1 };
    const first = await uplink({ serial: c.serial, samples: [], events: [ev] }).expect(200);
    expect(first.body.raised).toEqual(['strap_cut']);
    const again = await uplink({ serial: c.serial, samples: [], events: [ev] }).expect(200);
    expect(again.body.raised).toEqual([]);
    const alert = await prisma.alert.findFirstOrThrow({ where: { deviceId: c.deviceId } });
    expect(alert).toMatchObject({ type: 'strap_cut', severity: 'critical', lat: 14.78 });
    expect((await prisma.device.findUniqueOrThrow({ where: { id: c.deviceId } })).strapOk).toBe(false);

    // La bête apparaît « urgente » chez l'éleveur.
    const a = await http().get(`/api/v1/animals/${c.animalId}`).set(bearer(moussa)).expect(200);
    expect(a.body.status).toBe('alert');
    expect(a.body.topAlert.type).toBe('strap_cut');
  });

  it('batterie faible (< 15 %) puis batterie changée : alerte levée puis close', async () => {
    const c = await collaredAnimal('Pile');
    const low = await uplink({ serial: c.serial, samples: [{ ts: ago(2), batteryPct: 14 }] });
    expect(low.body.raised).toEqual(['low_battery']);
    await uplink({ serial: c.serial, samples: [{ ts: ago(1), batteryPct: 100 }] }).expect(200);
    const alert = await prisma.alert.findFirstOrThrow({
      where: { deviceId: c.deviceId, type: 'low_battery' },
      include: { events: true },
    });
    expect(alert.status).toBe('resolved');
    expect(alert.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['raised', 'auto_resolved']));
  });

  it('fièvre de plus de 30 min et bête immobile : alerte critique (RG-01, RG-03)', async () => {
    const c = await collaredAnimal('Fièvre');
    const samples = [50, 35, 20, 5].map((m) => ({ ts: ago(m), tempC: 40.2, activity: 6 }));
    const res = await uplink({ serial: c.serial, samples }).expect(200);
    expect(res.body.raised).toEqual(['critical_health']);
    // Une alerte moins grave n'est pas ajoutée par-dessus.
    const more = await uplink({ serial: c.serial, samples: [{ ts: ago(1), tempC: 40.1, activity: 50 }] });
    expect(more.body.raised).toEqual([]);
  });

  it('fièvre courte (< 30 min) : pas encore d’alerte', async () => {
    const c = await collaredAnimal('Chaud');
    const samples = [20, 10, 1].map((m) => ({ ts: ago(m), tempC: 40.0, activity: 50 }));
    const res = await uplink({ serial: c.serial, samples }).expect(200);
    expect(res.body.raised).toEqual([]);
  });

  it('collier muet : alerte « pas de signal », close dès qu’il reparle', async () => {
    const c = await collaredAnimal('Muet');
    await prisma.device.update({
      where: { id: c.deviceId },
      data: { lastSeenAt: new Date(Date.now() - 5 * 3600_000) },
    });
    await app.get(OfflineWatcher).check();
    const open = await prisma.alert.findFirstOrThrow({ where: { deviceId: c.deviceId, type: 'offline' } });
    expect(open.status).toBe('new');
    expect(open.details).toMatchObject({ silentHours: 5 });
    await app.get(OfflineWatcher).check(); // pas de doublon
    expect(await prisma.alert.count({ where: { deviceId: c.deviceId, type: 'offline' } })).toBe(1);
    await uplink({ serial: c.serial, samples: [{ ts: ago(0.2), tempC: 39 }] }).expect(200);
    const closed = await prisma.alert.findUniqueOrThrow({ where: { id: open.id } });
    expect(closed.status).toBe('resolved');
  });
});

describe('commandes : lumière et haut‑parleur', () => {
  it('l’éleveur fait clignoter le collier ; la commande suit attente → envoyée → acquittée', async () => {
    const c = await collaredAnimal('Lumière');
    const sent = await http()
      .post(`/api/v1/animals/${c.animalId}/collar/commands`)
      .set(bearer(moussa))
      .send({ type: 'led_on' })
      .expect(201);
    expect(sent.body[0]).toMatchObject({ type: 'led_on', status: 'pending' });
    // Double appui : pas de doublon.
    await http()
      .post(`/api/v1/animals/${c.animalId}/collar/commands`)
      .set(bearer(moussa))
      .send({ type: 'led_on' })
      .expect(201);
    expect(await prisma.deviceCommand.count({ where: { deviceId: c.deviceId } })).toBe(1);

    const up = await uplink({ serial: c.serial, samples: [{ ts: ago(0.5), tempC: 39 }] });
    expect(up.body.commands).toHaveLength(1);
    expect(up.body.commands[0]).toMatchObject({ type: 'led_on', payload: { durationMin: 5 } });
    let cmd = await prisma.deviceCommand.findFirstOrThrow({ where: { deviceId: c.deviceId } });
    expect(cmd.status).toBe('sent');

    await uplink({ serial: c.serial, samples: [], acks: [cmd.id] }).expect(200);
    cmd = await prisma.deviceCommand.findFirstOrThrow({ where: { deviceId: c.deviceId } });
    expect(cmd.status).toBe('acknowledged');

    const list = await http()
      .get(`/api/v1/animals/${c.animalId}/collar/commands`)
      .set(bearer(moussa))
      .expect(200);
    expect(list.body[0].status).toBe('acknowledged');
  });

  it('pas de commande sur la bête d’un autre éleveur, ni de déverrouillage depuis le Web', async () => {
    const c = await collaredAnimal('Privée');
    await http()
      .post(`/api/v1/animals/${c.animalId}/collar/commands`)
      .set(bearer(awa))
      .send({ type: 'led_on' })
      .expect(404);
    await http()
      .post(`/api/v1/animals/${c.animalId}/collar/commands`)
      .set(bearer(moussa))
      .send({ type: 'unlock' })
      .expect(400);
  });

  it('une bête sans collier ne reçoit pas de commande', async () => {
    const a = await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: 'Nue', species: 'caprin', breed: 'Djallonké', sex: 'male' })
      .expect(201);
    createdAnimals.push(a.body.id);
    const res = await http()
      .post(`/api/v1/animals/${a.body.id}/collar/commands`)
      .set(bearer(moussa))
      .send({ type: 'voice' })
      .expect(404);
    expect(res.body.code).toBe('no_collar');
  });
});

describe('parc de colliers (équipe)', () => {
  it('liste avec compteurs par état et filtre par problème', async () => {
    const res = await http().get('/api/v1/devices?limit=200').set(bearer(admin)).expect(200);
    expect(res.body.byState.active).toBeGreaterThanOrEqual(14);
    expect(res.body.byState.stock).toBeGreaterThanOrEqual(3);
    const bamba = res.body.items.find((d: { animal: { name: string } | null }) => d.animal?.name === 'Bamba');
    expect(bamba.issues).toContain('strap_cut');
    const low = await http().get('/api/v1/devices?issue=low_battery').set(bearer(admin)).expect(200);
    expect(low.body.items.map((d: { animal: { name: string } }) => d.animal.name)).toContain('Mame Diarra');
    const q = await http().get('/api/v1/devices?q=teranga').set(bearer(admin)).expect(200);
    expect(q.body.items).toHaveLength(1);
  });

  it('réservé à l’équipe ; seuls super admin et technicien gèrent le parc', async () => {
    await http().get('/api/v1/devices').set(bearer(moussa)).expect(403);
    await http().get('/api/v1/devices').set(bearer(finance)).expect(200);
    await http()
      .post('/api/v1/devices')
      .set(bearer(finance))
      .send({ serial: `${PREFIX}99`, firmware: '1.4.2' })
      .expect(403);
    // La finance ne fait pas non plus clignoter les colliers des éleveurs.
    const t = await prisma.animal.findFirstOrThrow({ where: { name: 'Teranga' } });
    await http()
      .post(`/api/v1/animals/${t.id}/collar/commands`)
      .set(bearer(finance))
      .send({ type: 'led_on' })
      .expect(403);
  });

  it('numéro déjà pris et formats invalides', async () => {
    const d = await newDevice();
    const dup = await http()
      .post('/api/v1/devices')
      .set(bearer(admin))
      .send({ serial: d.serial, firmware: '1.4.2' })
      .expect(409);
    expect(dup.body.code).toBe('device_taken');
    const bad = await http()
      .post('/api/v1/devices')
      .set(bearer(admin))
      .send({ serial: 'ABC', firmware: 'v2', simIccid: '12' })
      .expect(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field).sort()).toEqual([
      'firmware',
      'serial',
      'simIccid',
    ]);
  });

  it('pose datée : changer le collier d’une bête remet l’ancien en stock', async () => {
    const c = await collaredAnimal('Relais');
    const other = await newDevice();
    const res = await http()
      .post(`/api/v1/devices/${other.id}/assign`)
      .set(bearer(admin))
      .send({ animalId: c.animalId })
      .expect(200);
    expect(res.body).toMatchObject({ state: 'active', animal: { id: c.animalId } });
    const old = await http().get(`/api/v1/devices/${c.deviceId}`).set(bearer(admin)).expect(200);
    expect(old.body.state).toBe('stock');
    expect(old.body.animal).toBeNull();
    expect(old.body.history[0].endedAt).not.toBeNull();

    const a = await http().get(`/api/v1/animals/${c.animalId}`).set(bearer(moussa)).expect(200);
    expect(a.body.collar.serial).toBe(other.serial);

    // Un collier déjà porté ne peut pas être posé sur une autre bête.
    const b = await collaredAnimal('Autre');
    const busy = await http()
      .post(`/api/v1/devices/${other.id}/assign`)
      .set(bearer(admin))
      .send({ animalId: b.animalId })
      .expect(409);
    expect(busy.body.code).toBe('device_assigned');

    // Ni changer son état tant qu'il est porté.
    await http()
      .patch(`/api/v1/devices/${other.id}`)
      .set(bearer(admin))
      .send({ state: 'maintenance' })
      .expect(409);

    const off = await http()
      .post(`/api/v1/devices/${other.id}/unassign`)
      .set(bearer(admin))
      .expect(200);
    expect(off.body).toMatchObject({ state: 'stock', animal: null });
    const none = await http().get(`/api/v1/animals/${c.animalId}`).set(bearer(moussa)).expect(200);
    expect(none.body.collar).toBeNull();

    const repair = await http()
      .patch(`/api/v1/devices/${other.id}`)
      .set(bearer(admin))
      .send({ state: 'maintenance' })
      .expect(200);
    expect(repair.body.state).toBe('maintenance');
    await http()
      .post(`/api/v1/devices/${other.id}/assign`)
      .set(bearer(admin))
      .send({ animalId: c.animalId })
      .expect(409);
  });

  it('SIM suspendue puis réactivée, action journalisée', async () => {
    const d = await newDevice();
    const off = await http()
      .post(`/api/v1/devices/${d.id}/sim`)
      .set(bearer(admin))
      .send({ active: false })
      .expect(200);
    expect(off.body.simActive).toBe(false);
    await http().post(`/api/v1/devices/${d.id}/sim`).set(bearer(admin)).send({ active: true }).expect(200);
    const logs = await prisma.auditLog.findMany({
      where: { entity: 'device', entityId: d.id },
      orderBy: { at: 'asc' },
      select: { action: true },
    });
    expect(logs.map((l) => l.action)).toEqual([
      'device.created',
      'device.sim_suspended',
      'device.sim_resumed',
    ]);
  });
});

describe('courbes', () => {
  it('séries regroupées de Teranga sur 24 h et 7 jours', async () => {
    const t = await prisma.animal.findFirstOrThrow({ where: { name: 'Teranga' } });
    const day = await http()
      .get(`/api/v1/animals/${t.id}/telemetry?range=24h`)
      .set(bearer(moussa))
      .expect(200);
    expect(day.body.bucketMin).toBe(30);
    expect(day.body.points.length).toBeGreaterThanOrEqual(40);
    expect(day.body.thresholds.feverTempC).toBe(39.5);
    expect(Math.max(...day.body.points.map((p: { tempMaxC: number }) => p.tempMaxC))).toBeGreaterThan(39.5);
    const week = await http()
      .get(`/api/v1/animals/${t.id}/telemetry?range=7d`)
      .set(bearer(moussa))
      .expect(200);
    expect(week.body.points.length).toBeGreaterThan(40);
    expect(week.body.ruminationByDay.length).toBeGreaterThanOrEqual(7);
    await http().get(`/api/v1/animals/${t.id}/telemetry?range=1an`).set(bearer(moussa)).expect(400);
  });

  it('courbes invisibles pour un autre éleveur', async () => {
    const t = await prisma.animal.findFirstOrThrow({ where: { name: 'Teranga' } });
    await http().get(`/api/v1/animals/${t.id}/telemetry`).set(bearer(awa)).expect(404);
  });
});
