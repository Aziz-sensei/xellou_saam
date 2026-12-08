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
import { SettingsService } from '../src/settings/settings.service.js';

/** Lot 11 : passeport PDF, vérification publique et changement de propriétaire payé (RG‑13). */
let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());

let moussa: string;
let awa: string;
let admin: string;
let finance: string;
let tech: string;
let moussaFarm: string;
let awaFarm: string;
let animalId: string;
let deviceId: string;
let alertId: string;
let transferId: string;
let fee: number;
let startedAt: Date;
const FINANCE_EMAIL = 'finance-transfer-e2e@xellou.test';
const SERIAL = 'XS-E2E-TRF';

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const propose = (token: string, id: string, buyerPhone: string) =>
  http().post(`/api/v1/animals/${id}/transfers`).set(bearer(token)).send({ buyerPhone });
const settle = (token: string, paymentId: string, outcome: 'confirmed' | 'failed') =>
  http().post(`/api/v1/payments/${paymentId}/sandbox`).set(bearer(token)).send({ outcome }).expect(200);

beforeAll(async () => {
  startedAt = new Date();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.user.deleteMany({ where: { email: FINANCE_EMAIL } });
  await prisma.user.create({ data: { fullName: 'Finance Transferts', email: FINANCE_EMAIL, role: 'finance' } });
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
  finance = await tokenFor({ email: FINANCE_EMAIL });
  tech = await tokenFor({ email: 'technicien@xellou.test' });
  moussaFarm = (await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Keur Moussa' } })).id;
  awaFarm = (await prisma.farm.findFirstOrThrow({ where: { owner: { phone: '+221780000002' } } })).id;
  fee = (await app.get(SettingsService).get()).transferFeeFcfa;

  await prisma.device.deleteMany({ where: { serial: SERIAL } });
  const animal = await prisma.animal.create({
    data: { farmId: moussaFarm, name: 'Bouba Vente', species: 'bovin', breed: 'Gobra', sex: 'male' },
  });
  animalId = animal.id;
  const device = await prisma.device.create({ data: { serial: SERIAL, firmware: '1.0.0', state: 'active' } });
  deviceId = device.id;
  await prisma.deviceAssignment.create({ data: { deviceId, animalId } });
  alertId = (
    await prisma.alert.create({
      data: { type: 'critical_health', severity: 'critical', farmId: moussaFarm, animalId, deviceId },
    })
  ).id;
  // Trajet fait chez le vendeur, une heure avant la vente.
  await prisma.telemetry.create({
    data: { deviceId, animalId, ts: new Date(Date.now() - 3600_000), lat: 14.7, lng: -17.4 },
  });
});

afterAll(async () => {
  if (prisma && animalId) {
    const transfers = (await prisma.ownershipTransfer.findMany({ where: { animalId }, select: { id: true } })).map((t) => t.id);
    await prisma.payment.deleteMany({ where: { transferId: { in: transfers } } });
    await prisma.ownershipTransfer.deleteMany({ where: { animalId } });
    await prisma.notification.deleteMany({ where: { templateKey: { startsWith: 'transfer.' }, createdAt: { gte: startedAt } } });
    await prisma.notification.deleteMany({ where: { alertId } });
    await prisma.alertEvent.deleteMany({ where: { alertId } });
    await prisma.alert.deleteMany({ where: { animalId } });
    await prisma.telemetry.deleteMany({ where: { deviceId } });
    await prisma.deviceCommand.deleteMany({ where: { deviceId } });
    await prisma.deviceAssignment.deleteMany({ where: { animalId } });
    await prisma.device.deleteMany({ where: { id: deviceId } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ entityId: { in: [animalId, ...transfers] } }, { entity: 'transfer' }], at: { gte: startedAt } },
    });
    await prisma.animal.delete({ where: { id: animalId } });
    await prisma.user.deleteMany({ where: { email: FINANCE_EMAIL } });
  }
  await app?.close();
});

describe('vente d’une bête (RG‑13)', () => {
  it('seul le propriétaire vend, à un éleveur inscrit, une vente à la fois', async () => {
    await propose(awa, animalId, '780000002').expect(404); // ne voit pas la bête
    await propose(admin, animalId, '780000002').expect(403);
    const unknown = await propose(moussa, animalId, '770009999').expect(404);
    expect(unknown.body.code).toBe('buyer_not_found');
    await propose(moussa, animalId, '12').expect(400);
    expect((await propose(moussa, animalId, '770000001').expect(400)).body.code).toBe('buyer_is_seller');

    const r = await propose(moussa, animalId, '78 000 00 02').expect(201);
    transferId = r.body.id;
    expect(r.body).toMatchObject({ status: 'pending', role: 'seller', feeFcfa: fee });
    expect(r.body.buyer.phone).not.toContain('780000002'); // numéro masqué pour le vendeur
    expect((await propose(moussa, animalId, '780000002').expect(409)).body.code).toBe('transfer_already_pending');

    const a = await http().get(`/api/v1/animals/${animalId}`).set(bearer(moussa)).expect(200);
    expect(a.body.pendingTransfer).toMatchObject({ id: transferId, feeFcfa: fee });
    expect(a.body.passportCode).toMatch(/^[0-9A-F]{12}$/);
    expect(a.body.canSell).toBe(true);
  });

  it('l’acheteur est prévenu (message + SMS) et voit l’offre ; chacun son rôle', async () => {
    const awaUser = await prisma.user.findFirstOrThrow({ where: { phone: '+221780000002' } });
    const n = await prisma.notification.findMany({ where: { userId: awaUser.id, templateKey: 'transfer.offer', createdAt: { gte: startedAt } } });
    expect(n.map((x) => x.channel).sort()).toEqual(['in_app', 'sms']);
    const mine = await http().get('/api/v1/transfers').set(bearer(awa)).expect(200);
    expect(mine.body.incoming.map((t: { id: string }) => t.id)).toContain(transferId);
    const v = await http().get(`/api/v1/transfers/${transferId}`).set(bearer(awa)).expect(200);
    expect(v.body).toMatchObject({ role: 'buyer', status: 'pending', sandbox: true });
    expect(v.body.buyerFarms.map((f: { id: string }) => f.id)).toContain(awaFarm);
    await http().get(`/api/v1/transfers/${transferId}`).set(bearer(tech)).expect(200); // équipe
    await http().post(`/api/v1/transfers/${transferId}/decline`).set(bearer(moussa)).expect(404);
    await http().post(`/api/v1/transfers/${transferId}/cancel`).set(bearer(awa)).expect(404);
    await http().post(`/api/v1/transfers/${transferId}/checkout`).set(bearer(moussa)).send({ provider: 'wave' }).expect(404);
  });

  it('paiement refusé : la vente reste ouverte ; paiement en cours : pas d’annulation', async () => {
    const c = await http()
      .post(`/api/v1/transfers/${transferId}/checkout`)
      .set(bearer(awa))
      .set('Idempotency-Key', 'trf-e2e-key-1')
      .send({ provider: 'wave', farmId: awaFarm })
      .expect(201);
    expect(c.body).toMatchObject({ status: 'pending', amountFcfa: fee, transferId });
    const again = await http()
      .post(`/api/v1/transfers/${transferId}/checkout`)
      .set(bearer(awa))
      .set('Idempotency-Key', 'trf-e2e-key-1')
      .send({ provider: 'wave', farmId: awaFarm })
      .expect(201);
    expect(again.body.id).toBe(c.body.id);
    expect((await http().post(`/api/v1/transfers/${transferId}/cancel`).set(bearer(moussa)).expect(409)).body.code).toBe(
      'transfer_payment_pending',
    );
    const failed = await settle(awa, c.body.id, 'failed');
    expect(failed.body.status).toBe('failed');
    const t = await prisma.ownershipTransfer.findUniqueOrThrow({ where: { id: transferId } });
    expect(t.status).toBe('pending');
    expect((await prisma.animal.findUniqueOrThrow({ where: { id: animalId } })).farmId).toBe(moussaFarm);
  });

  it('frais payés : la bête, son passeport et son collier changent de ferme', async () => {
    const c = await http()
      .post(`/api/v1/transfers/${transferId}/checkout`)
      .set(bearer(awa))
      .send({ provider: 'orange_money' })
      .expect(201);
    const paid = await settle(awa, c.body.id, 'confirmed');
    expect(paid.body.status).toBe('confirmed');

    const t = await prisma.ownershipTransfer.findUniqueOrThrow({ where: { id: transferId } });
    expect(t).toMatchObject({ status: 'completed', paymentId: c.body.id, toFarmId: awaFarm, fromFarmId: moussaFarm });
    expect((await prisma.animal.findUniqueOrThrow({ where: { id: animalId } })).farmId).toBe(awaFarm);
    // Alerte de l'ancienne ferme close, avec la raison.
    const alert = await prisma.alert.findUniqueOrThrow({ where: { id: alertId }, include: { events: true } });
    expect(alert.status).toBe('resolved');
    expect(alert.events.map((e) => e.kind)).toContain('transferred');
    // Le collier reçoit les zones de la nouvelle ferme.
    expect(await prisma.deviceCommand.count({ where: { deviceId, type: 'sync_zones', status: 'pending' } })).toBe(1);
    // Les deux éleveurs sont prévenus ; le changement est au journal.
    expect(await prisma.notification.count({ where: { templateKey: 'transfer.completed', channel: 'in_app', createdAt: { gte: startedAt } } })).toBe(2);
    expect(await prisma.auditLog.count({ where: { action: 'animal.transferred', entityId: animalId } })).toBe(1);

    await http().get(`/api/v1/animals/${animalId}`).set(bearer(moussa)).expect(404);
    const a = await http().get(`/api/v1/animals/${animalId}`).set(bearer(awa)).expect(200);
    expect(a.body.farmId).toBe(awaFarm);
    expect(a.body.collar.serial).toBe(SERIAL);
    expect(a.body.transfers[0]).toMatchObject({ from: 'Moussa Ndiaye' });
    expect(a.body.pendingTransfer).toBeNull();
    // L'acheteur ne voit pas les trajets faits chez le vendeur.
    const track = await http().get(`/api/v1/animals/${animalId}/track?hours=24`).set(bearer(awa)).expect(200);
    expect(track.body.points).toHaveLength(0);
    const staffTrack = await http().get(`/api/v1/animals/${animalId}/track?hours=24`).set(bearer(admin)).expect(200);
    expect(staffTrack.body.points.length).toBeGreaterThan(0);
  });

  it('idempotent, facturé à l’acheteur, frais non remboursables, compté en finance', async () => {
    const p = await prisma.payment.findFirstOrThrow({ where: { transferId, status: 'confirmed' } });
    await settle(awa, p.id, 'confirmed'); // renvoi : sans effet
    expect(await prisma.auditLog.count({ where: { action: 'animal.transferred', entityId: animalId } })).toBe(1);
    const bill = await http().get(`/api/v1/billing/farms/${awaFarm}`).set(bearer(awa)).expect(200);
    expect(bill.body.payments.some((x: { transferId: string | null }) => x.transferId)).toBe(false);
    const equipped = await prisma.animal.count({ where: { farmId: awaFarm, lifeStatus: 'active', assignments: { some: { endedAt: null } } } });
    expect(bill.body.equippedAnimals).toBe(equipped);
    const refund = await http().post(`/api/v1/payments/${p.id}/refund`).set(bearer(finance)).send({ note: 'essai e2e' });
    expect(refund.status).toBe(409);
    const report = await http().get('/api/v1/reports/finance?period=30d').set(bearer(finance)).expect(200);
    expect(report.body.kpis.transferFeesFcfa).toBeGreaterThanOrEqual(fee);
    const csv = await http().get('/api/v1/reports/finance.csv?period=30d').set(bearer(finance)).expect(200);
    expect(csv.text).toContain('Frais de transfert');
  });

  it('refus par l’acheteur, expiration, vol : la vente se ferme', async () => {
    // Awa revend à Moussa, qui refuse.
    const r1 = await propose(awa, animalId, '770000001').expect(201);
    await http().post(`/api/v1/transfers/${r1.body.id}/decline`).set(bearer(moussa)).expect(200);
    expect((await prisma.ownershipTransfer.findUniqueOrThrow({ where: { id: r1.body.id } })).status).toBe('declined');
    await http().post(`/api/v1/transfers/${r1.body.id}/checkout`).set(bearer(moussa)).send({ provider: 'wave' }).expect(409);

    // Vente non payée à temps.
    const r2 = await propose(awa, animalId, '770000001').expect(201);
    await prisma.ownershipTransfer.update({ where: { id: r2.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const v = await http().get(`/api/v1/transfers/${r2.body.id}`).set(bearer(moussa)).expect(200);
    expect(v.body.status).toBe('expired');
    expect((await http().post(`/api/v1/transfers/${r2.body.id}/checkout`).set(bearer(moussa)).send({ provider: 'wave' }).expect(409)).body.code).toBe('transfer_closed');

    // Déclarée volée : la vente en cours est annulée, la bête ne peut plus être vendue.
    const r3 = await propose(awa, animalId, '770000001').expect(201);
    await http().post(`/api/v1/animals/${animalId}/stolen`).set(bearer(awa)).expect(200);
    expect((await prisma.ownershipTransfer.findUniqueOrThrow({ where: { id: r3.body.id } })).status).toBe('cancelled');
    expect((await propose(awa, animalId, '770000001').expect(409)).body.code).toBe('animal_not_active');
  });
});

describe('passeport PDF et vérification publique', () => {
  it('PDF pour qui voit la bête, avec le code du passeport', async () => {
    const r = await http()
      .get(`/api/v1/animals/${animalId}/passport.pdf`)
      .set(bearer(awa))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toContain('passeport-Bouba-Vente');
    const pdf = (r.body as Buffer).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdf).toContain('Passeport de la b\\352te');
    expect(pdf).toContain('/verifier/');
    await http().get(`/api/v1/animals/${animalId}/passport.pdf`).set(bearer(moussa)).expect(404);
    await http().get(`/api/v1/animals/${animalId}/passport.pdf`).set(bearer(tech)).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'animal.passport_exported', entityId: animalId } })).toBe(2);
  });

  it('vérification sans compte : authentique, VOLÉ, sans donnée personnelle', async () => {
    const { passportCode } = await prisma.animal.findUniqueOrThrow({ where: { id: animalId } });
    const spaced = passportCode.toLowerCase().replace(/(.{4})/g, '$1 ').trim();
    const r = await http().get(`/api/v1/passports/verify/${encodeURIComponent(spaced)}`).expect(200);
    expect(r.body).toMatchObject({ code: passportCode, authentic: true, lifeStatus: 'stolen', name: 'Bouba Vente', collar: true });
    expect(r.body.ownerInitials).toMatch(/^[A-Z]\./);
    const text = JSON.stringify(r.body);
    const awaUser = await prisma.user.findFirstOrThrow({ where: { phone: '+221780000002' } });
    const farm = await prisma.farm.findUniqueOrThrow({ where: { id: awaFarm } });
    expect(text).not.toContain('+221');
    expect(text).not.toContain(awaUser.fullName.split(' ').pop()!);
    expect(text).not.toContain(farm.name);
    await http().get('/api/v1/passports/verify/000000000000').expect(404);
    await http().get('/api/v1/passports/verify/pas-un-code').expect(404);
  });
});
