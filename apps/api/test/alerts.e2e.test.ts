import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import { TokensService } from '../src/auth/tokens.service.js';
import { DevSmsProvider } from '../src/auth/sms.provider.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { DEV_SECRETS } from '../src/config/env.js';

let app: INestApplication;
let prisma: PrismaService;
let port: number;
const http = () => request(app.getHttpServer());
const KEY = process.env.INGEST_KEY ?? DEV_SECRETS.INGEST_KEY;
const PREFIX = 'XS-95'; // colliers créés par ces tests (nettoyés à la fin)
const FINANCE_EMAIL = 'finance-alerts-e2e@xellou.test';
const MOUSSA_PHONE = '+221770000001';
const createdAnimals: string[] = [];
const createdRecords: string[] = [];
const sockets: Socket[] = [];
let serialN = 0;

let moussa: string;
let awa: string;
let admin: string;
let tech: string;
let finance: string;
let techId: string;

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const uplink = (body: object) => http().post('/api/v1/ingest/uplinks').set('X-Ingest-Key', KEY).send(body);

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.listen(0, '127.0.0.1');
  port = (app.getHttpServer().address() as { port: number }).port;
  prisma = app.get(PrismaService);
  await cleanup();
  moussa = await tokenFor({ phone: MOUSSA_PHONE });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  tech = await tokenFor({ email: 'technicien@xellou.test' });
  techId = (await prisma.user.findFirstOrThrow({ where: { email: 'technicien@xellou.test' } })).id;
  await prisma.user.create({ data: { fullName: 'Finance Alertes', email: FINANCE_EMAIL, role: 'finance' } });
  finance = await tokenFor({ email: FINANCE_EMAIL });
});

async function cleanup() {
  const ids = (
    await prisma.device.findMany({ where: { serial: { startsWith: PREFIX } }, select: { id: true } })
  ).map((d) => d.id);
  const alerts = (
    await prisma.alert.findMany({
      where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] },
      select: { id: true },
    })
  ).map((a) => a.id);
  await prisma.notification.deleteMany({
    where: { OR: [{ alertId: { in: alerts } }, { templateKey: 'reminder', payload: { path: ['key'], string_contains: ':vaccin e2e:' } }] },
  });
  await prisma.auditLog.deleteMany({ where: { entity: 'alert', entityId: { in: alerts } } });
  await prisma.alert.deleteMany({ where: { id: { in: alerts } } });
  await prisma.telemetry.deleteMany({ where: { deviceId: { in: ids } } });
  await prisma.deviceCommand.deleteMany({ where: { deviceId: { in: ids } } });
  await prisma.deviceAssignment.deleteMany({
    where: { OR: [{ deviceId: { in: ids } }, { animalId: { in: createdAnimals } }] },
  });
  await prisma.device.deleteMany({ where: { id: { in: ids } } });
  await prisma.auditLog.deleteMany({ where: { entity: 'device', entityId: { in: ids } } });
  await prisma.healthRecord.deleteMany({ where: { id: { in: createdRecords } } });
  await prisma.animal.deleteMany({ where: { id: { in: createdAnimals } } });
  await prisma.session.deleteMany({ where: { user: { email: FINANCE_EMAIL } } });
  await prisma.user.deleteMany({ where: { email: FINANCE_EMAIL } });
}

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  if (prisma) await cleanup();
  await app?.close();
});

async function collaredAnimal(name: string) {
  const animal = await http()
    .post('/api/v1/animals')
    .set(bearer(moussa))
    .send({ name, species: 'ovin', breed: 'Ladoum', sex: 'female' })
    .expect(201);
  createdAnimals.push(animal.body.id);
  serialN++;
  const serial = `${PREFIX}${String(serialN).padStart(2, '0')}`;
  const dev = await http()
    .post('/api/v1/devices')
    .set(bearer(admin))
    .send({ serial, firmware: '1.4.2' })
    .expect(201);
  await http()
    .post(`/api/v1/devices/${dev.body.id}/assign`)
    .set(bearer(admin))
    .send({ animalId: animal.body.id })
    .expect(200);
  return { animalId: animal.body.id as string, deviceId: dev.body.id as string, serial };
}

async function strapCut(name: string) {
  const c = await collaredAnimal(name);
  await uplink({ serial: c.serial, samples: [], events: [{ type: 'strap_cut', ts: ago(1), lat: 14.78, lng: -17.1 }] }).expect(200);
  const alert = await prisma.alert.findFirstOrThrow({ where: { deviceId: c.deviceId, type: 'strap_cut' } });
  return { ...c, alertId: alert.id };
}

function connect(token: string | undefined): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(`http://127.0.0.1:${port}`, {
      path: '/api/v1/socket.io',
      auth: token ? { token } : {},
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(s);
    s.once('ready', () => resolve(s));
    s.once('auth_error', (e: { code: string }) => reject(new Error(e.code)));
    s.once('connect_error', reject);
  });
}

const nextEvent = <T>(s: Socket, event: string, match: (d: T) => boolean = () => true, ms = 5000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`pas d’événement ${event}`)), ms);
    const on = (d: T) => {
      if (!match(d)) return;
      clearTimeout(timer);
      s.off(event, on);
      resolve(d);
    };
    s.on(event, on);
  });

describe('temps réel', () => {
  it('refuse une connexion sans jeton valide', async () => {
    await expect(connect(undefined)).rejects.toThrow('unauthorized');
    await expect(connect('faux.jeton.ici')).rejects.toThrow('unauthorized');
  });

  it('une alerte levée arrive en direct chez l’éleveur et l’équipe, pas chez une autre ferme', async () => {
    const [m, a, s] = await Promise.all([connect(moussa), connect(awa), connect(admin)]);
    const awaGot: unknown[] = [];
    a.on('alert', (d) => awaGot.push(d));
    const name = 'Direct';
    type Ev = { action: string; alert: { type: string; animalName: string } };
    const mine = nextEvent<Ev>(m, 'alert', (d) => d.alert.animalName === name);
    const staff = nextEvent<Ev>(s, 'alert', (d) => d.alert.animalName === name);
    const notif = nextEvent<{ templateKey: string }>(m, 'notification', (d) => d.templateKey === 'alert.strap_cut');
    await strapCut(name);
    expect((await mine).action).toBe('raised');
    expect((await staff).alert.type).toBe('strap_cut');
    expect((await notif).templateKey).toBe('alert.strap_cut');
    await new Promise((r) => setTimeout(r, 300));
    expect(awaGot).toHaveLength(0);
  });
});

describe('notifications et SMS', () => {
  it('alerte critique : message dans l’application + SMS envoyé tout de suite', async () => {
    const c = await strapCut('Texto');
    const notes = await prisma.notification.findMany({ where: { alertId: c.alertId } });
    expect(notes.map((n) => n.channel).sort()).toEqual(['in_app', 'sms']);
    expect(notes.find((n) => n.channel === 'sms')!.status).toBe('sent');
    const outbox = await app.get(DevSmsProvider).outbox(MOUSSA_PHONE);
    expect(outbox[0]!.text).toContain('la sangle du collier de Texto a été coupée');
    expect(outbox[0]!.text).toContain('openstreetmap.org/?mlat=14.78000');
  });

  it('alertes moins graves : un seul SMS regroupé ; moyenne : pas de SMS', async () => {
    const svc = app.get(NotificationsService);
    await svc.flushSms();
    const a = await collaredAnimal('Fievre1');
    const b = await collaredAnimal('Fievre2');
    const hot = [50, 35, 20, 5].map((m) => ({ ts: ago(m), tempC: 40.0, activity: 60 }));
    await uplink({ serial: a.serial, samples: hot }).expect(200);
    await uplink({ serial: b.serial, samples: hot }).expect(200);
    const low = await collaredAnimal('Pile');
    await uplink({ serial: low.serial, samples: [{ ts: ago(1), batteryPct: 10 }] }).expect(200);
    const lowAlert = await prisma.alert.findFirstOrThrow({ where: { deviceId: low.deviceId } });
    expect(await prisma.notification.count({ where: { alertId: lowAlert.id, channel: 'sms' } })).toBe(0);

    expect(await svc.flushSms()).toBe(1);
    const sms = (await app.get(DevSmsProvider).outbox(MOUSSA_PHONE))[0]!.text;
    expect(sms).toContain('2 alertes');
    expect(sms).toContain('Fievre1 a de la fièvre');
    expect(sms).toContain('Fievre2 a de la fièvre');
  });

  it('centre de messages : non lus, puis tout marquer comme lu', async () => {
    const list = await http().get('/api/v1/notifications').set(bearer(moussa)).expect(200);
    expect(list.body.unread).toBeGreaterThan(0);
    expect(list.body.items[0]).toHaveProperty('alertStatus');
    const r = await http().post('/api/v1/notifications/read').set(bearer(moussa)).send({}).expect(200);
    expect(r.body.unread).toBe(0);
    const awaList = await http().get('/api/v1/notifications').set(bearer(awa)).expect(200);
    expect(awaList.body.items.every((n: { payload: { animalName?: string } }) => n.payload.animalName !== 'Texto')).toBe(true);
  });

  it('rappels de soins J‑7 regroupés, jamais deux fois (RG‑14)', async () => {
    const svc = app.get(NotificationsService);
    const due = new Date(Date.now() + 7 * 86_400_000);
    const animals = [await collaredAnimal('Vacc1'), await collaredAnimal('Vacc2')];
    for (const a of animals) {
      const r = await prisma.healthRecord.create({
        data: { animalId: a.animalId, type: 'vaccine', label: 'Vaccin E2E', dueAt: due },
      });
      createdRecords.push(r.id);
    }
    expect(await svc.remind()).toBeGreaterThanOrEqual(1);
    expect(await svc.remind()).toBe(0);
    const n = await prisma.notification.findFirstOrThrow({
      where: { channel: 'sms', templateKey: 'reminder', payload: { path: ['text'], string_contains: 'Vaccin E2E' } },
    });
    expect((n.payload as { text: string }).text).toBe(
      'Xellou Sam — Rappel : Vaccin E2E dans 7 jours pour Vacc1 et Vacc2.',
    );
  });
});

describe('centre d’alertes', () => {
  it('liste triée de la plus grave, compteurs, recherche', async () => {
    const res = await http().get('/api/v1/alerts').set(bearer(admin)).expect(200);
    expect(res.body.counts.all).toBeGreaterThanOrEqual(5);
    expect(res.body.items[0].severity).toBe('critical');
    expect(res.body.items[0].owner.phone).toBeTruthy();
    const q = await http().get('/api/v1/alerts?q=teranga').set(bearer(admin)).expect(200);
    expect(q.body.items.map((a: { animal: { name: string } }) => a.animal.name)).toEqual(['Teranga']);
    const crit = await http().get('/api/v1/alerts?severity=critical').set(bearer(admin)).expect(200);
    expect(crit.body.items.every((a: { severity: string }) => a.severity === 'critical')).toBe(true);
  });

  it('un éleveur ne voit que ses alertes, sans coordonnées ni numéro', async () => {
    const res = await http().get('/api/v1/alerts').set(bearer(awa)).expect(200);
    expect(res.body.items.every((a: { farm: { name: string } }) => a.farm.name !== 'Ferme Keur Moussa')).toBe(true);
    const mine = await http().get('/api/v1/alerts').set(bearer(moussa)).expect(200);
    expect(mine.body.items[0].lat).toBeNull();
    expect(mine.body.items[0].owner.phone).toBeUndefined();
    const id = mine.body.items[0].id;
    await http().get(`/api/v1/alerts/${id}`).set(bearer(awa)).expect(404);
  });

  it('je m’en occupe → confier → commenter → résolue → rouvrir, avec historique', async () => {
    const c = await strapCut('Workflow');
    const take = await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(admin)).send({ action: 'take' }).expect(200);
    expect(take.body.status).toBe('in_progress');
    expect(take.body.assignee.fullName).toBe('Awa Diagne');
    const assign = await http()
      .post(`/api/v1/alerts/${c.alertId}/actions`)
      .set(bearer(admin))
      .send({ action: 'assign', userId: techId })
      .expect(200);
    expect(assign.body.assignee.fullName).toBe('Ibrahima Fall');
    await http()
      .post(`/api/v1/alerts/${c.alertId}/actions`)
      .set(bearer(tech))
      .send({ action: 'comment', note: 'Éleveur appelé, il part voir.' })
      .expect(200);
    const done = await http()
      .post(`/api/v1/alerts/${c.alertId}/actions`)
      .set(bearer(tech))
      .send({ action: 'resolve', note: 'Bête retrouvée.' })
      .expect(200);
    expect(done.body.status).toBe('resolved');
    expect(done.body.resolvedAt).toBeTruthy();
    // Déjà close : on ne la reclôt pas.
    const again = await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(admin)).send({ action: 'false_alarm' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('alert_status_conflict');
    const re = await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(admin)).send({ action: 'reopen' }).expect(200);
    expect(re.body.status).toBe('in_progress');
    expect(re.body.events.map((e: { kind: string }) => e.kind)).toEqual([
      'raised',
      'take',
      'assign',
      'comment',
      'resolve',
      'reopen',
    ]);
    expect(await prisma.auditLog.count({ where: { entity: 'alert', entityId: c.alertId } })).toBe(4);
  });

  it('escalader monte la sévérité ; confier à quelqu’un sans droit est refusé', async () => {
    const low = await collaredAnimal('Escalade');
    await uplink({ serial: low.serial, samples: [{ ts: ago(1), batteryPct: 9 }] }).expect(200);
    const alert = await prisma.alert.findFirstOrThrow({ where: { deviceId: low.deviceId } });
    const up = await http().post(`/api/v1/alerts/${alert.id}/actions`).set(bearer(admin)).send({ action: 'escalate' }).expect(200);
    expect(up.body.severity).toBe('high');
    const moussaId = (await prisma.user.findFirstOrThrow({ where: { phone: MOUSSA_PHONE } })).id;
    const bad = await http()
      .post(`/api/v1/alerts/${alert.id}/actions`)
      .set(bearer(admin))
      .send({ action: 'assign', userId: moussaId });
    expect(bad.status).toBe(409);
    expect(bad.body.code).toBe('assignee_invalid');
  });

  it('éleveur : « j’ai vu » et « c’est moi qui ai retiré le collier », rien d’autre', async () => {
    const c = await strapCut('Retrait');
    const seen = await http().get(`/api/v1/alerts/${c.alertId}`).set(bearer(moussa)).expect(200);
    expect(seen.body.can).toEqual({ handle: false, acknowledge: true, falseAlarm: true });
    await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(moussa)).send({ action: 'acknowledge' }).expect(200);
    await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(moussa)).send({ action: 'resolve' }).expect(403);
    await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(moussa)).send({ action: 'take' }).expect(403);
    const off = await http()
      .post(`/api/v1/alerts/${c.alertId}/actions`)
      .set(bearer(moussa))
      .send({ action: 'false_alarm' })
      .expect(200);
    expect(off.body.status).toBe('false_alarm');
    expect(off.body.events.at(-1)).toMatchObject({ kind: 'false_alarm', note: 'L’éleveur a retiré le collier lui-même.' });
    // Une alerte de santé ne se déclare pas « fausse » par l'éleveur.
    const teranga = (await http().get('/api/v1/alerts?q=teranga').set(bearer(moussa)).expect(200)).body.items[0];
    await http().post(`/api/v1/alerts/${teranga.id}/actions`).set(bearer(moussa)).send({ action: 'false_alarm' }).expect(403);
  });

  it('finance consulte sans traiter ; une autre ferme ne peut rien', async () => {
    const list = await http().get('/api/v1/alerts').set(bearer(finance)).expect(200);
    const id = list.body.items[0].id;
    await http().post(`/api/v1/alerts/${id}/actions`).set(bearer(finance)).send({ action: 'take' }).expect(403);
    await http().get('/api/v1/alerts/assignees').set(bearer(finance)).expect(403);
    const mine = (await http().get('/api/v1/alerts').set(bearer(moussa)).expect(200)).body.items[0].id;
    await http().post(`/api/v1/alerts/${mine}/actions`).set(bearer(awa)).send({ action: 'acknowledge' }).expect(404);
  });

  it('une prise en charge est diffusée en direct à la ferme', async () => {
    const c = await strapCut('Suivi');
    const m = await connect(moussa);
    const ev = nextEvent<{ action: string; alert: { id: string; status: string } }>(
      m,
      'alert',
      (d) => d.alert.id === c.alertId && d.action === 'updated',
    );
    await http().post(`/api/v1/alerts/${c.alertId}/actions`).set(bearer(admin)).send({ action: 'take' }).expect(200);
    expect((await ev).alert.status).toBe('in_progress');
  });
});

describe('tableau de bord de l’équipe', () => {
  it('indicateurs, urgences, 12 mois, régions', async () => {
    const res = await http().get('/api/v1/admin/dashboard').set(bearer(finance)).expect(200);
    expect(res.body.urgent.length).toBeGreaterThan(0);
    expect(res.body.urgent.every((a: { severity: string }) => ['critical', 'high'].includes(a.severity))).toBe(true);
    expect(res.body.animals.total).toBeGreaterThanOrEqual(16);
    expect(res.body.collars.worn).toBeGreaterThanOrEqual(14);
    expect(res.body.equipped).toHaveLength(12);
    expect(res.body.regions.map((r: { region: string }) => r.region)).toContain('Thiès');
    await http().get('/api/v1/admin/dashboard').set(bearer(moussa)).expect(403);
  });

  it('compteurs de la cloche', async () => {
    const res = await http().get('/api/v1/alerts/counts').set(bearer(admin)).expect(200);
    expect(res.body.open.critical).toBeGreaterThan(0);
    expect(res.body.urgentNew).toBeGreaterThan(0);
  });
});
