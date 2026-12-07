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
import { DevSmsProvider } from '../src/auth/sms.provider.js';
import { DEV_SECRETS } from '../src/config/env.js';

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const KEY = process.env.INGEST_KEY ?? DEV_SECRETS.INGEST_KEY;
const FINANCE_EMAIL = 'finance-vets-e2e@xellou.test';
const TEST_VET = 'Dr Test E2E';
const SERIAL = 'XS-9401';
const createdAnimals: string[] = [];

let moussa: string;
let awa: string;
let admin: string;
let finance: string;
let farmId: string;
let awaFarmId: string;
let startedAt: Date;

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

const vetBody = {
  fullName: TEST_VET,
  clinic: 'Cabinet des tests',
  phone: '77 123 45 67',
  location: { lat: 14.8, lng: -16.95 },
  coverageKm: 25,
  languages: ['wo', 'fr'],
  rating: 4.5,
  responseMin: 15,
  nightDuty: false,
  feeFcfa: 9000,
  schedules: [{ weekday: 1, opens: '08:00', closes: '12:00' }],
};

beforeAll(async () => {
  startedAt = new Date();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  await cleanup();
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  await prisma.user.create({ data: { fullName: 'Finance Vétos', email: FINANCE_EMAIL, role: 'finance' } });
  finance = await tokenFor({ email: FINANCE_EMAIL });
  farmId = (await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Keur Moussa' } })).id;
  awaFarmId = (await prisma.farm.findFirstOrThrow({ where: { owner: { phone: '+221780000002' } } })).id;
});

async function cleanup() {
  const vets = await prisma.vet.findMany({ where: { fullName: TEST_VET }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { entity: 'vet', entityId: { in: vets.map((v) => v.id) } } });
  await prisma.vet.deleteMany({ where: { fullName: TEST_VET } });
  if (startedAt) {
    await prisma.vetContact.deleteMany({ where: { at: { gte: startedAt } } });
    await prisma.alertEvent.deleteMany({ where: { kind: 'vet_contacted', at: { gte: startedAt } } });
  }
  const devices = (await prisma.device.findMany({ where: { serial: SERIAL }, select: { id: true } })).map((d) => d.id);
  const alerts = (
    await prisma.alert.findMany({
      where: { OR: [{ deviceId: { in: devices } }, { animalId: { in: createdAnimals } }] },
      select: { id: true },
    })
  ).map((a) => a.id);
  await prisma.notification.deleteMany({ where: { alertId: { in: alerts } } });
  await prisma.alert.deleteMany({ where: { id: { in: alerts } } });
  await prisma.telemetry.deleteMany({ where: { deviceId: { in: devices } } });
  await prisma.deviceCommand.deleteMany({ where: { deviceId: { in: devices } } });
  await prisma.deviceAssignment.deleteMany({ where: { deviceId: { in: devices } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'device', entityId: { in: devices } } });
  await prisma.device.deleteMany({ where: { id: { in: devices } } });
  await prisma.animal.deleteMany({ where: { id: { in: createdAnimals } } });
  await prisma.session.deleteMany({ where: { user: { email: FINANCE_EMAIL } } });
  await prisma.user.deleteMany({ where: { email: FINANCE_EMAIL } });
}

afterAll(async () => {
  if (prisma) await cleanup();
  await app?.close();
});

type Near = {
  id: string;
  fullName: string;
  distanceKm: number | null;
  covers: boolean;
  available: boolean;
  availability: { state: string };
};

describe('vétérinaires pour une ferme (RG‑19)', () => {
  it('disponibles et couvrant la ferme d’abord, avec distance ; hors zone signalé', async () => {
    const res = await http().get(`/api/v1/vets/nearby?farmId=${farmId}`).set(bearer(moussa)).expect(200);
    const items = res.body.items as Near[];
    expect(res.body.farmLocated).toBe(true);
    expect(items.length).toBe(5);
    const rank = (v: Near) => (v.available && v.covers ? 0 : v.available ? 1 : v.covers ? 2 : 3);
    for (let i = 1; i < items.length; i++) expect(rank(items[i]!)).toBeGreaterThanOrEqual(rank(items[i - 1]!));
    // Une vétérinaire de garde la nuit couvre toujours la ferme : il y a toujours quelqu'un à appeler.
    expect(rank(items[0]!)).toBe(0);
    const sarr = items.find((v) => v.fullName === 'Dr Ousmane Sarr')!;
    expect(sarr.covers).toBe(false);
    expect(sarr.distanceKm).toBeGreaterThan(30);
    expect(items.find((v) => v.fullName === 'Dr Mariama Faye')!.distanceKm).toBeCloseTo(3.9, 0);
  });

  it('une autre ferme : introuvable', async () => {
    await http().get(`/api/v1/vets/nearby?farmId=${awaFarmId}`).set(bearer(moussa)).expect(404);
    await http().get(`/api/v1/vets/nearby?farmId=${awaFarmId}`).set(bearer(awa)).expect(200);
  });
});

describe('annuaire (équipe)', () => {
  let vetId: string;

  it('réservé à l’équipe ; finance consulte sans modifier', async () => {
    await http().get('/api/v1/vets').set(bearer(moussa)).expect(403);
    const list = await http().get('/api/v1/vets').set(bearer(finance)).expect(200);
    expect(list.body.partners).toBe(5);
    expect(list.body.onDutyTonight).toBe(2);
    await http().post('/api/v1/vets').set(bearer(finance)).send(vetBody).expect(403);
  });

  it('refuse une fiche incomplète, champ par champ', async () => {
    const res = await http()
      .post('/api/v1/vets')
      .set(bearer(admin))
      .send({ ...vetBody, phone: '12', languages: [], schedules: [{ weekday: 1, opens: '18:00', closes: '08:00' }] })
      .expect(400);
    const fields = res.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['phone', 'languages', 'schedules.0.closes']));
  });

  it('ajouter, modifier les horaires, désactiver : disparaît des propositions', async () => {
    const created = await http().post('/api/v1/vets').set(bearer(admin)).send(vetBody).expect(201);
    vetId = created.body.id;
    expect(created.body).toMatchObject({ phone: '+221771234567', feeFcfa: 9000, isPartner: true });
    expect(created.body.location.lat).toBeCloseTo(14.8, 5);
    const near1 = await http().get(`/api/v1/vets/nearby?farmId=${farmId}`).set(bearer(moussa)).expect(200);
    expect(near1.body.items.map((v: Near) => v.fullName)).toContain(TEST_VET);

    const patched = await http()
      .patch(`/api/v1/vets/${vetId}`)
      .set(bearer(admin))
      .send({ schedules: [{ weekday: 2, opens: '09:00', closes: '17:00' }], isPartner: false })
      .expect(200);
    expect(patched.body.schedules).toEqual([{ weekday: 2, opens: '09:00', closes: '17:00' }]);
    expect(patched.body.isPartner).toBe(false);
    const near2 = await http().get(`/api/v1/vets/nearby?farmId=${farmId}`).set(bearer(moussa)).expect(200);
    expect(near2.body.items.map((v: Near) => v.fullName)).not.toContain(TEST_VET);
    expect(await prisma.auditLog.count({ where: { entity: 'vet', entityId: vetId, action: 'vet.deactivated' } })).toBe(1);
  });
});

describe('appeler et envoyer la fiche', () => {
  it('la fiche de Teranga part par SMS au vétérinaire, l’équipe le voit dans l’alerte', async () => {
    const teranga = await prisma.animal.findFirstOrThrow({ where: { name: 'Teranga' } });
    const vet = await prisma.vet.findFirstOrThrow({ where: { fullName: 'Dr Aminata Diallo' } });
    const res = await http()
      .post(`/api/v1/vets/${vet.id}/contact`)
      .set(bearer(moussa))
      .send({ channel: 'call', animalId: teranga.id })
      .expect(200);
    expect(res.body.shared).toBe(true);
    expect(res.body.text).toContain('Fiche : Teranga, Ovin');
    expect(res.body.text).toContain('Fièvre prolongée et ne bouge presque plus');
    const sms = (await app.get(DevSmsProvider).outbox(vet.phone))[0]!;
    expect(sms.text).toBe(res.body.text);
    const alert = await prisma.alert.findFirstOrThrow({
      where: { animalId: teranga.id, status: { in: ['new', 'in_progress'] } },
      include: { events: true },
    });
    expect(alert.events.map((e) => e.kind)).toContain('vet_contacted');
    expect(await prisma.vetContact.count({ where: { vetId: vet.id, animalId: teranga.id, shared: true } })).toBe(1);
  });

  it('sans envoi de fiche : appel noté seulement ; pas pour la bête d’une autre ferme', async () => {
    const vet = await prisma.vet.findFirstOrThrow({ where: { fullName: 'Dr Mariama Faye' } });
    const r = await http()
      .post(`/api/v1/vets/${vet.id}/contact`)
      .set(bearer(moussa))
      .send({ channel: 'whatsapp', farmId, share: false })
      .expect(200);
    expect(r.body).toEqual({ shared: false, text: null });
    const awaAnimal = await prisma.animal.findFirstOrThrow({ where: { farmId: awaFarmId } });
    await http()
      .post(`/api/v1/vets/${vet.id}/contact`)
      .set(bearer(moussa))
      .send({ channel: 'call', animalId: awaAnimal.id })
      .expect(404);
  });
});

describe('maladie grave : le vétérinaire est proposé tout de suite (RG‑03)', () => {
  it('SMS à l’éleveur avec le vétérinaire disponible, et trace dans l’alerte', async () => {
    const animal = await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: 'Malade', species: 'ovin', breed: 'Ladoum', sex: 'female' })
      .expect(201);
    createdAnimals.push(animal.body.id);
    const dev = await http().post('/api/v1/devices').set(bearer(admin)).send({ serial: SERIAL, firmware: '1.4.2' }).expect(201);
    await http().post(`/api/v1/devices/${dev.body.id}/assign`).set(bearer(admin)).send({ animalId: animal.body.id }).expect(200);
    const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
    const samples = [50, 35, 20, 5].map((m) => ({ ts: ago(m), tempC: 40.3, activity: 5 }));
    const up = await http().post('/api/v1/ingest/uplinks').set('X-Ingest-Key', KEY).send({ serial: SERIAL, samples }).expect(200);
    expect(up.body.raised).toEqual(['critical_health']);
    const alert = await prisma.alert.findFirstOrThrow({ where: { animalId: animal.body.id }, include: { events: true } });
    expect(alert.events.map((e) => e.kind)).toEqual(['raised', 'vet_suggested']);
    const sms = (await app.get(DevSmsProvider).outbox('+221770000001'))[0]!.text;
    expect(sms).toContain('Malade est très malade');
    expect(sms).toMatch(/Vétérinaire disponible : Dr .+, 77 000 01 0\d\./);
  });
});
