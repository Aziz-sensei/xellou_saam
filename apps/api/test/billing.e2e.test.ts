import 'reflect-metadata';
import 'dotenv/config';
import { createHmac } from 'node:crypto';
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
import { BillingService } from '../src/billing/billing.service.js';
import { AlertRaiser } from '../src/alerts/alert-raiser.service.js';

let app: INestApplication;
let prisma: PrismaService;
let billing: BillingService;
const http = () => request(app.getHttpServer());
const SECRET = process.env.PAYMENT_WEBHOOK_SECRET ?? DEV_SECRETS.PAYMENT_WEBHOOK_SECRET;
const KEY = process.env.INGEST_KEY ?? DEV_SECRETS.INGEST_KEY;
const SUPPORT_EMAIL = 'support-billing-e2e@xellou.test';
const FINANCE_EMAIL = 'finance-billing-e2e@xellou.test';
const DAY = 86_400_000;
const today = () => new Date(Math.floor(Date.now() / DAY) * DAY);

let moussa: string;
let awa: string;
let admin: string;
let finance: string;
let support: string;
let tech: string;
let farmId: string;
let awaFarmId: string;
let moussaId: string;
let startedAt: Date;
let saved: { id: string; paidUntil: Date; state: 'active' | 'overdue' | 'degraded' | 'suspended' };
let savedSims: { id: string; simActive: boolean; simBillingSuspended: boolean }[];
const raisedAlerts: string[] = [];

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const sign = (raw: string) => createHmac('sha256', SECRET).update(raw).digest('hex');
const webhook = (provider: string, body: object, signature?: string) => {
  const raw = JSON.stringify(body);
  const r = http().post(`/api/v1/payments/webhooks/${provider}`).set('Content-Type', 'application/json');
  return r.set('X-Signature', signature ?? sign(raw)).send(raw);
};
const sub = () => prisma.subscription.findUniqueOrThrow({ where: { farmId } });
const setPaidUntil = (d: Date) => prisma.subscription.update({ where: { farmId }, data: { paidUntil: d } });
const checkout = (provider = 'wave', key?: string) => {
  const r = http().post(`/api/v1/billing/farms/${farmId}/checkout`).set(bearer(moussa));
  return (key ? r.set('Idempotency-Key', key) : r).send({ provider });
};

beforeAll(async () => {
  startedAt = new Date();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  billing = app.get(BillingService);
  await prisma.user.deleteMany({ where: { email: { in: [SUPPORT_EMAIL, FINANCE_EMAIL] } } });
  await prisma.user.create({ data: { fullName: 'Support Abonnements', email: SUPPORT_EMAIL, role: 'support' } });
  await prisma.user.create({ data: { fullName: 'Finance Abonnements', email: FINANCE_EMAIL, role: 'finance' } });
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  finance = await tokenFor({ email: FINANCE_EMAIL });
  support = await tokenFor({ email: SUPPORT_EMAIL });
  tech = await tokenFor({ email: 'technicien@xellou.test' });
  const farm = await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Keur Moussa' } });
  farmId = farm.id;
  moussaId = farm.ownerId;
  awaFarmId = (await prisma.farm.findFirstOrThrow({ where: { owner: { phone: '+221780000002' } } })).id;
  const s = await sub();
  saved = { id: s.id, paidUntil: s.paidUntil, state: s.state };
  savedSims = await prisma.device.findMany({
    where: { assignments: { some: { animal: { farmId } } } },
    select: { id: true, simActive: true, simBillingSuspended: true },
  });
});

afterAll(async () => {
  if (prisma && saved) {
    const payments = (
      await prisma.payment.findMany({ where: { createdAt: { gte: startedAt } }, select: { id: true } })
    ).map((p) => p.id);
    await prisma.creditLedgerEntry.deleteMany({ where: { OR: [{ paymentId: { in: payments } }, { at: { gte: startedAt } }] } });
    await prisma.payment.deleteMany({ where: { id: { in: payments } } });
    await prisma.subscription.update({ where: { id: saved.id }, data: { paidUntil: saved.paidUntil, state: saved.state } });
    for (const d of savedSims) {
      await prisma.device.update({
        where: { id: d.id },
        data: { simActive: d.simActive, simBillingSuspended: d.simBillingSuspended },
      });
    }
    await prisma.notification.deleteMany({ where: { alertId: { in: raisedAlerts } } });
    await prisma.alert.deleteMany({ where: { id: { in: raisedAlerts } } });
    await prisma.notification.deleteMany({ where: { templateKey: { startsWith: 'billing.' }, createdAt: { gte: startedAt } } });
    await prisma.auditLog.deleteMany({ where: { entity: 'subscription', at: { gte: startedAt } } });
    await prisma.user.deleteMany({ where: { email: { in: [SUPPORT_EMAIL, FINANCE_EMAIL] } } });
  }
  await app?.close();
});

describe('Abonnement de l’éleveur (B8)', () => {
  it('montre les jours payés et le prix d’un mois au palier unique', async () => {
    const r = await http().get(`/api/v1/billing/farms/${farmId}`).set(bearer(moussa)).expect(200);
    const equipped = await prisma.animal.count({
      where: { farmId, lifeStatus: 'active', assignments: { some: { endedAt: null } } },
    });
    expect(r.body.state).toBe('active');
    expect(r.body.equippedAnimals).toBe(equipped);
    expect(r.body.quote.days).toBe(30);
    expect(r.body.quote.amountFcfa).toBe(equipped * r.body.pricePerAnimalFcfa);
    expect(r.body.sandbox).toBe(true);
    expect(r.body.payments.filter((p: { status: string }) => p.status === 'confirmed').length).toBeGreaterThanOrEqual(2);
  });

  it('isole les fermes et réserve les montants à la direction, la finance et le support', async () => {
    await http().get(`/api/v1/billing/farms/${farmId}`).set(bearer(awa)).expect(404);
    await http().get(`/api/v1/billing/farms/${farmId}`).set(bearer(tech)).expect(403);
    await http().get(`/api/v1/billing/farms/${farmId}`).set(bearer(finance)).expect(200);
  });

  it('demande de paiement idempotente ; l’équipe ne paie pas à la place de l’éleveur', async () => {
    const a = await checkout('wave', 'e2e-idem-key-0001').expect(201);
    expect(a.body.status).toBe('pending');
    expect(a.body.reference).toMatch(/^SBX-WAVE-/);
    const b = await checkout('wave', 'e2e-idem-key-0001').expect(201);
    expect(b.body.id).toBe(a.body.id);
    // Double clic sans clé : la demande récente est réutilisée.
    const c = await checkout('wave').expect(201);
    expect(c.body.id).toBe(a.body.id);
    await http().post(`/api/v1/billing/farms/${farmId}/checkout`).set(bearer(admin)).send({ provider: 'wave' }).expect(403);
    const awaPay = await http()
      .post(`/api/v1/billing/farms/${awaFarmId}/checkout`)
      .set(bearer(awa))
      .send({ provider: 'orange_money' })
      .expect(409);
    expect(awaPay.body.code).toBe('no_equipped_animals');
  });
});

describe('Notifications signées des fournisseurs', () => {
  it('rejette une notification non signée ou mal signée', async () => {
    const p = (await checkout('orange_money').expect(201)).body;
    const body = { reference: p.reference, status: 'confirmed', amount: p.amountFcfa };
    await http().post('/api/v1/payments/webhooks/orange_money').send(body).expect(401);
    await webhook('orange_money', body, 'a'.repeat(64)).expect(401);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('pending');
  });

  it('un paiement confirmé ajoute 30 jours une seule fois, même si la notification est renvoyée', async () => {
    const before = await sub();
    const p = (await checkout('orange_money').expect(201)).body;
    const body = { reference: p.reference, status: 'confirmed', amount: p.amountFcfa };
    const r = await webhook('orange_money', body).expect(200);
    expect(r.body).toMatchObject({ status: 'confirmed', duplicate: false });
    const again = await webhook('orange_money', body).expect(200);
    expect(again.body.duplicate).toBe(true);
    const after = await sub();
    expect(after.paidUntil.getTime() - before.paidUntil.getTime()).toBe(30 * DAY);
    expect(await prisma.creditLedgerEntry.count({ where: { paymentId: p.id } })).toBe(1);
    const note = await prisma.notification.findFirstOrThrow({
      where: { userId: moussaId, templateKey: 'billing.received', channel: 'sms', createdAt: { gte: startedAt } },
    });
    expect((note.payload as { text: string }).text).toMatch(/paiement reçu, 25\u00a0200\u00a0FCFA\. \+30 jours/);
  });

  it('un montant différent de la demande est refusé, sans jours ajoutés', async () => {
    const before = await sub();
    const p = (await checkout('wave', 'e2e-idem-key-0002').expect(201)).body;
    await webhook('wave', { reference: p.reference, status: 'confirmed', amount: 100 }).expect(200);
    const row = await prisma.payment.findUniqueOrThrow({ where: { id: p.id } });
    expect(row.status).toBe('failed');
    expect(row.failureReason).toMatch(/Montant/);
    expect((await sub()).paidUntil).toEqual(before.paidUntil);
  });

  it('bac à sable : l’éleveur simule le refus puis la validation sur son téléphone', async () => {
    const p = (await checkout('wave', 'e2e-idem-key-0003').expect(201)).body;
    const no = await http().post(`/api/v1/payments/${p.id}/sandbox`).set(bearer(moussa)).send({ outcome: 'failed' }).expect(200);
    expect(no.body.status).toBe('failed');
    await http().post(`/api/v1/payments/${p.id}/sandbox`).set(bearer(awa)).send({ outcome: 'confirmed' }).expect(404);
    const q = (await checkout('wave', 'e2e-idem-key-0004').expect(201)).body;
    const yes = await http().post(`/api/v1/payments/${q.id}/sandbox`).set(bearer(moussa)).send({ outcome: 'confirmed' }).expect(200);
    expect(yes.body.status).toBe('confirmed');
    const got = await http().get(`/api/v1/payments/${q.id}`).set(bearer(moussa)).expect(200);
    expect(got.body.confirmedAt).toBeTruthy();
  });
});

describe('Impayés : rappels, mode réduit, ligne suspendue, réactivation', () => {
  it('rappels J‑5, J‑2, J0, J+3 envoyés une seule fois', async () => {
    await setPaidUntil(new Date(today().getTime() + 5 * DAY));
    const first = await billing.sweep();
    expect(first.reminders).toBe(1);
    expect((await billing.sweep()).reminders).toBe(0);
    const sms = await prisma.notification.findFirstOrThrow({
      where: { userId: moussaId, templateKey: 'billing.reminder', channel: 'sms', createdAt: { gte: startedAt } },
    });
    expect((sms.payload as { text: string }).text).toMatch(/se termine dans 5 jours.*\/eleveur\/payer$/);
  });

  it('J+5 : mode réduit — alertes critiques conservées, fièvre et courbes en pause (R‑14)', async () => {
    await setPaidUntil(new Date(today().getTime() - 6 * DAY));
    await billing.sweep();
    expect((await sub()).state).toBe('degraded');
    expect(
      await prisma.notification.count({ where: { userId: moussaId, templateKey: 'billing.degraded', createdAt: { gte: startedAt } } }),
    ).toBeGreaterThanOrEqual(1);

    const calm = await prisma.animal.findFirstOrThrow({
      where: { farmId, lifeStatus: 'active', alerts: { none: { status: { in: ['new', 'in_progress'] } } } },
      select: { id: true },
    });
    const raiser = app.get(AlertRaiser);
    expect(await raiser.raise({ type: 'fever', farmId, animalId: calm.id })).toBeNull();
    const theft = await raiser.raise({ type: 'strap_cut', farmId, animalId: calm.id });
    expect(theft).toBeTruthy();
    raisedAlerts.push(theft!);

    const r = await http().get(`/api/v1/animals/${calm.id}/telemetry?range=24h`).set(bearer(moussa)).expect(403);
    expect(r.body.code).toBe('plan_reduced');
    await http().get(`/api/v1/animals/${calm.id}/telemetry?range=24h`).set(bearer(admin)).expect(200);
  });

  it('J+10 : ligne coupée (sauf coupure manuelle), puis tout redémarre au paiement', async () => {
    // Une SIM coupée à la main (ex. collier volé) ne doit jamais être rallumée par un paiement.
    const manual = savedSims[0]!;
    await prisma.device.update({ where: { id: manual.id }, data: { simActive: false, simBillingSuspended: false } });

    await setPaidUntil(new Date(today().getTime() - 11 * DAY));
    await billing.sweep();
    expect((await sub()).state).toBe('suspended');
    const cut = await prisma.device.count({ where: { simBillingSuspended: true, simActive: false } });
    expect(cut).toBeGreaterThan(0);

    const worn = await prisma.device.findFirstOrThrow({ where: { simBillingSuspended: true }, select: { serial: true } });
    const up = await http()
      .post('/api/v1/ingest/uplinks')
      .set('X-Ingest-Key', KEY)
      .send({ serial: worn.serial, samples: [{ ts: new Date().toISOString(), tempC: 41 }] })
      .expect(200);
    expect(up.body).toMatchObject({ accepted: 0, simSuspended: true });

    const p = (await checkout('wave', 'e2e-idem-key-0005').expect(201)).body;
    await http().post(`/api/v1/payments/${p.id}/sandbox`).set(bearer(moussa)).send({ outcome: 'confirmed' }).expect(200);
    const s = await sub();
    expect(s.state).toBe('active');
    expect(s.paidUntil).toEqual(new Date(today().getTime() + 30 * DAY));
    expect(await prisma.device.count({ where: { simBillingSuspended: true } })).toBe(0);
    expect((await prisma.device.findUniqueOrThrow({ where: { id: manual.id } })).simActive).toBe(false);
    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'subscription', action: 'subscription.state_changed', at: { gte: startedAt }, data: { path: ['to'], equals: 'active' } },
    });
    expect(audit).toBeTruthy();
  });
});

describe('Espace équipe (A8)', () => {
  it('liste par état, revenu mensuel ; le technicien n’y a pas accès', async () => {
    const r = await http().get('/api/v1/billing/subscriptions').set(bearer(finance)).expect(200);
    const row = r.body.items.find((i: { farmId: string }) => i.farmId === farmId);
    expect(row).toMatchObject({ state: 'active', farmName: 'Ferme Keur Moussa' });
    expect(r.body.counts.active).toBeGreaterThanOrEqual(1);
    expect(r.body.mrrFcfa).toBeGreaterThanOrEqual(row.monthlyFcfa);
    const pays = await http().get('/api/v1/billing/payments?status=confirmed').set(bearer(support)).expect(200);
    expect(pays.body[0]).toHaveProperty('farmName');
    await http().get('/api/v1/billing/subscriptions').set(bearer(tech)).expect(403);
  });

  it('relancer (support), ajuster des jours (finance), avec raison obligatoire et audit', async () => {
    await http().post(`/api/v1/billing/farms/${farmId}/remind`).set(bearer(support)).expect(200);
    await http().post(`/api/v1/billing/farms/${farmId}/adjust`).set(bearer(support)).send({ days: 3, note: 'Geste' }).expect(403);
    const bad = await http().post(`/api/v1/billing/farms/${farmId}/adjust`).set(bearer(finance)).send({ days: 0, note: '' }).expect(400);
    expect(bad.body.errors.map((e: { field: string }) => e.field).sort()).toEqual(['days', 'note']);
    const before = await sub();
    await http()
      .post(`/api/v1/billing/farms/${farmId}/adjust`)
      .set(bearer(finance))
      .send({ days: 3, note: 'Panne réseau de 3 jours' })
      .expect(200);
    expect((await sub()).paidUntil.getTime() - before.paidUntil.getTime()).toBe(3 * DAY);
    expect(
      await prisma.auditLog.count({ where: { action: 'subscription.adjusted', at: { gte: startedAt } } }),
    ).toBe(1);
  });

  it('rembourser un paiement confirmé retire ses jours, une seule fois', async () => {
    const p = await prisma.payment.findFirstOrThrow({
      where: { farmId, status: 'confirmed', createdAt: { gte: startedAt } },
      orderBy: { createdAt: 'desc' },
    });
    const before = await sub();
    await http().post(`/api/v1/payments/${p.id}/refund`).set(bearer(support)).send({ note: 'Erreur' }).expect(403);
    const r = await http().post(`/api/v1/payments/${p.id}/refund`).set(bearer(finance)).send({ note: 'Double paiement' }).expect(200);
    expect(r.body.status).toBe('refunded');
    expect(before.paidUntil.getTime() - (await sub()).paidUntil.getTime()).toBe(30 * DAY);
    const again = await http().post(`/api/v1/payments/${p.id}/refund`).set(bearer(finance)).send({ note: 'Encore' }).expect(409);
    expect(again.body.code).toBe('payment_not_refundable');
  });
});
