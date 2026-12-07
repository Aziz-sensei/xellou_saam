import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@xellou/shared';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SessionsService } from '../src/auth/sessions.service.js';
import { TokensService } from '../src/auth/tokens.service.js';

/** Lot 9 : paramètres, rapports, journal d'audit, équipe et rôles. */
let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const API = '/api/v1';
const STAFF_EMAIL = 'equipe-lot9-e2e@xellou.test';

let admin: string;
let adminId: string;
let tech: string;
let moussa: string;
let staffId: string;
let savedSettings: { key: string; value: unknown; updatedBy: string | null }[];
let device: { id: string; batteryPct: number | null };

async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  const s = await app.get(SessionsService).create(u.id, u.role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: u.id, role: u.role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const patchSettings = (t: string, body: object) => http().patch(`${API}/settings`).set(bearer(t)).send(body);

async function cleanStaff() {
  const u = await prisma.user.findUnique({ where: { email: STAFF_EMAIL }, select: { id: true } });
  if (!u) return;
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: u.id }, { entity: 'user', entityId: u.id }] } });
  await prisma.user.delete({ where: { id: u.id } });
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  savedSettings = (await prisma.setting.findMany()).map((s) => ({ key: s.key, value: s.value, updatedBy: s.updatedBy }));
  await prisma.setting.deleteMany();
  await cleanStaff();
  staffId = (await prisma.user.create({ data: { fullName: 'Équipe Lot Neuf', email: STAFF_EMAIL, role: 'support' } })).id;
  admin = await tokenFor({ email: 'admin@xellou.test' });
  adminId = (await prisma.user.findFirstOrThrow({ where: { email: 'admin@xellou.test' } })).id;
  tech = await tokenFor({ email: 'technicien@xellou.test' });
  moussa = await tokenFor({ phone: '+221770000001' });
  device = await prisma.device.findFirstOrThrow({
    where: { state: 'active', simActive: true },
    select: { id: true, batteryPct: true },
    orderBy: { serial: 'asc' },
  });
});

afterAll(async () => {
  await prisma.device.update({ where: { id: device.id }, data: { batteryPct: device.batteryPct } });
  await prisma.setting.deleteMany();
  for (const s of savedSettings) {
    await prisma.setting.create({ data: { key: s.key, value: s.value as object, updatedBy: s.updatedBy } });
  }
  await cleanStaff();
  await app.close();
});

describe('paramètres (A10)', () => {
  it('tout compte connecté lit les paramètres ; les valeurs par défaut sont celles du cahier des charges', async () => {
    const r = await http().get(`${API}/settings`).set(bearer(moussa)).expect(200);
    expect(r.body.values).toEqual(DEFAULT_SETTINGS);
    expect(r.body.defaults).toEqual(DEFAULT_SETTINGS);
    expect(r.body.changed).toEqual({});
  });

  it('seul le super admin modifie ; valeurs bornées ; champs inconnus refusés', async () => {
    await patchSettings(tech, { lowBatteryPct: 20 }).expect(403);
    await patchSettings(admin, { lowBatteryPct: 90 }).expect(400);
    await patchSettings(admin, { inconnu: 1 }).expect(400);
    const r = await patchSettings(admin, { degradedAfterDaysPastDue: 12, suspendedAfterDaysPastDue: 10 }).expect(400);
    expect(r.body.errors.map((e: { field: string }) => e.field)).toContain('suspendedAfterDaysPastDue');
  });

  it('un nouveau seuil de batterie s’applique aussitôt à la flotte, et est audité', async () => {
    await prisma.device.update({ where: { id: device.id }, data: { batteryPct: 30 } });
    const before = await http().get(`${API}/devices/${device.id}`).set(bearer(admin)).expect(200);
    expect(before.body.issues).not.toContain('low_battery');

    const r = await patchSettings(admin, { lowBatteryPct: 35, reminderDaysLeft: [0, 7, -3] }).expect(200);
    expect(r.body.values.lowBatteryPct).toBe(35);
    expect(r.body.values.reminderDaysLeft).toEqual([7, 0, -3]);
    expect(r.body.changed.lowBatteryPct.by).toBeTruthy();

    const after = await http().get(`${API}/devices/${device.id}`).set(bearer(admin)).expect(200);
    expect(after.body.issues).toContain('low_battery');

    const meta = await http().get(`${API}/meta/rules`).expect(200);
    expect(JSON.stringify(meta.body)).toContain('"lowBatteryPct":35');

    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'settings.updated', actorId: adminId },
      orderBy: { at: 'desc' },
    });
    expect(log.data).toMatchObject({ lowBatteryPct: { from: 15, to: 35 } });
  });

  it('revenir à la valeur du cahier des charges supprime le réglage enregistré', async () => {
    await patchSettings(admin, { lowBatteryPct: DEFAULT_SETTINGS.lowBatteryPct, reminderDaysLeft: DEFAULT_SETTINGS.reminderDaysLeft }).expect(200);
    expect(await prisma.setting.count()).toBe(0);
  });
});

describe('rapports (A9)', () => {
  it('finance : chiffres, série par tranche et par moyen ; interdit au technicien', async () => {
    const r = await http().get(`${API}/reports/finance?period=12m`).set(bearer(admin)).expect(200);
    expect(r.body.series).toHaveLength(12);
    expect(r.body.kpis).toHaveProperty('collectedFcfa');
    expect(r.body.kpis).toHaveProperty('mrrFcfa');
    const sum = r.body.series.reduce((s: number, b: { wave: number; orange_money: number }) => s + b.wave + b.orange_money, 0);
    expect(sum).toBe(r.body.kpis.collectedFcfa);
    await http().get(`${API}/reports/finance`).set(bearer(tech)).expect(403);
    await http().get(`${API}/reports/finance?period=2y`).set(bearer(admin)).expect(400);
  });

  it('santé : alertes par type et gravité, délais de traitement', async () => {
    const r = await http().get(`${API}/reports/health?period=3m`).set(bearer(tech)).expect(200);
    expect(r.body.series).toHaveLength(13);
    const total = Object.values(r.body.bySeverity as Record<string, number>).reduce((s, n) => s + n, 0);
    expect(total).toBe(r.body.kpis.alerts);
    expect(r.body.byType).toHaveProperty('strap_cut');
  });

  it('équipements : colliers par état, en ligne, commandes', async () => {
    const r = await http().get(`${API}/reports/equipment`).set(bearer(tech)).expect(200);
    const total = Object.values(r.body.byState as Record<string, number>).reduce((s, n) => s + n, 0);
    expect(total).toBe(r.body.kpis.devices);
    expect(r.body.kpis.online).toBeLessThanOrEqual(r.body.kpis.active);
  });

  it('exports CSV : BOM, point‑virgule, nom de fichier', async () => {
    const r = await http().get(`${API}/reports/equipment.csv`).set(bearer(admin)).buffer(true).expect(200);
    expect(r.headers['content-type']).toContain('text/csv');
    expect(r.headers['content-disposition']).toMatch(/xellou-equipements-30d-\d{4}-\d{2}-\d{2}\.csv/);
    expect(r.text.charCodeAt(0)).toBe(0xfeff);
    expect(r.text.split('\r\n')[0]).toContain('Collier;État;En ligne');
    await http().get(`${API}/reports/finance.csv`).set(bearer(tech)).expect(403);
    await http().get(`${API}/reports/finance.csv?period=3m`).set(bearer(admin)).expect(200);
  });
});

describe('équipe et rôles', () => {
  it('le super admin change un rôle : audité, l’intéressé est déconnecté', async () => {
    const staffToken = await tokenFor({ email: STAFF_EMAIL });
    await http().get(`${API}/users`).set(bearer(staffToken)).expect(200);

    const r = await http().patch(`${API}/users/${staffId}`).set(bearer(admin)).send({ role: 'finance' }).expect(200);
    expect(r.body.role).toBe('finance');
    await http().get(`${API}/users`).set(bearer(staffToken)).expect(401);

    const log = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'user', entityId: staffId } });
    expect(log.action).toBe('user.role_changed');
    expect(log.data).toEqual({ role: { from: 'support', to: 'finance' } });
  });

  it('suspendre puis réactiver ; la liste de l’équipe ne contient pas d’éleveurs', async () => {
    await http().patch(`${API}/users/${staffId}`).set(bearer(admin)).send({ status: 'suspended' }).expect(200);
    const t = await tokenFor({ email: STAFF_EMAIL });
    await http().get(`${API}/reports/finance`).set(bearer(t)).expect(401);
    await http().patch(`${API}/users/${staffId}`).set(bearer(admin)).send({ status: 'active' }).expect(200);

    const list = await http().get(`${API}/users?scope=staff`).set(bearer(admin)).expect(200);
    expect(list.body.every((u: { role: string }) => !u.role.startsWith('breeder'))).toBe(true);
    expect(list.body.find((u: { id: string }) => u.id === staffId)).toMatchObject({ status: 'active', mfaEnabled: false });
  });

  it('interdits : soi‑même, rôle d’un éleveur, autre rôle que super admin', async () => {
    await http().patch(`${API}/users/${adminId}`).set(bearer(admin)).send({ status: 'suspended' }).expect(403);
    const breeder = await prisma.user.findFirstOrThrow({ where: { phone: '+221770000001' } });
    await http().patch(`${API}/users/${breeder.id}`).set(bearer(admin)).send({ role: 'support' }).expect(400);
    await http().patch(`${API}/users/${staffId}`).set(bearer(tech)).send({ role: 'support' }).expect(403);
    await http().patch(`${API}/users/${staffId}`).set(bearer(admin)).send({ role: 'breeder_owner' }).expect(400);
  });
});

describe('journal d’audit', () => {
  it('liste filtrée et paginée ; filtres disponibles ; export CSV', async () => {
    const r = await http().get(`${API}/audit?entity=user&entityId=${staffId}&limit=2`).set(bearer(admin)).expect(200);
    expect(r.body.total).toBe(3);
    expect(r.body.items).toHaveLength(2);
    expect(r.body.items[0].actor.fullName).toBeTruthy();
    expect(new Date(r.body.items[0].at) >= new Date(r.body.items[1].at)).toBe(true);

    const f = await http().get(`${API}/audit/facets`).set(bearer(admin)).expect(200);
    expect(f.body.actions).toContain('settings.updated');
    expect(f.body.entities).toContain('user');

    const csv = await http().get(`${API}/audit/export.csv?action=settings.updated`).set(bearer(admin)).buffer(true).expect(200);
    expect(csv.text.split('\r\n')[0]).toBe('﻿Date;Auteur;Rôle;Action;Objet;Identifiant;Détails');
    expect(csv.text).toContain('settings.updated');
  });

  it('réservé au super admin et au support', async () => {
    await http().get(`${API}/audit`).set(bearer(tech)).expect(403);
    await http().get(`${API}/audit`).set(bearer(moussa)).expect(403);
    await http().get(`${API}/audit?from=pas-une-date`).set(bearer(admin)).expect(400);
  });
});
