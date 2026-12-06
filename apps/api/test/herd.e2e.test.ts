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
import type { Role } from '../src/generated/prisma/enums.js';

/** PNG 1×1 valide. */
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415478' +
    '9c63f8cfc00000030101' +
    '00c9fe92ef0000000049454e44ae426082',
  'hex',
);

let app: INestApplication;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());
const createdAnimals: string[] = [];
const createdUsers: string[] = [];

/** Jeton d'accès pour un compte du seed (sans passer par le SMS : couvert par auth.e2e). */
async function tokenFor(where: { phone?: string; email?: string }): Promise<string> {
  const u = await prisma.user.findFirstOrThrow({ where, select: { id: true, role: true } });
  return tokenForUser(u.id, u.role);
}
async function tokenForUser(id: string, role: Role): Promise<string> {
  const s = await app.get(SessionsService).create(id, role, { userAgent: 'e2e' });
  return app.get(TokensService).signAccess({ sub: id, role, sid: s.sessionId });
}
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

let moussa: string;
let awa: string;
let admin: string;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.init();
  prisma = app.get(PrismaService);
  moussa = await tokenFor({ phone: '+221770000001' });
  awa = await tokenFor({ phone: '+221780000002' });
  admin = await tokenFor({ email: 'admin@xellou.test' });
});

afterAll(async () => {
  if (prisma) {
    // Les tests remettent la base dans l'état du seed.
    await prisma.healthRecord.deleteMany({ where: { animalId: { in: createdAnimals } } });
    await prisma.animal.deleteMany({ where: { id: { in: createdAnimals } } });
    await prisma.farm.deleteMany({ where: { ownerId: { in: createdUsers } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
  await app?.close();
});

async function newAnimal(token: string, body: Record<string, unknown> = {}) {
  const res = await http()
    .post('/api/v1/animals')
    .set(bearer(token))
    .send({ name: 'Test', species: 'ovin', breed: 'Ladoum', sex: 'female', ...body })
    .expect(201);
  createdAnimals.push(res.body.id);
  return res.body as { id: string; farmName: string; lifeStatus: string; canManage: boolean };
}

describe('cheptel : lecture et périmètre', () => {
  it('l’éleveur voit ses 14 bêtes avec leur état calculé', async () => {
    const res = await http().get('/api/v1/animals').set(bearer(moussa)).expect(200);
    expect(res.body.total).toBe(14);
    const byName = Object.fromEntries(
      res.body.items.map((a: { name: string }) => [a.name, a]),
    ) as Record<string, { status: string; topAlert: { type: string } | null; collar: unknown }>;
    expect(byName.Teranga?.status).toBe('alert');
    expect(byName.Teranga?.topAlert?.type).toBe('critical_health');
    expect(byName.Bamba?.topAlert?.type).toBe('strap_cut');
    expect(byName.Coumba?.status).toBe('watch');
    expect(byName.Fatou?.status).toBe('off');
    expect(byName.Sokhna?.collar).not.toBeNull();
  });

  it('un autre éleveur ne voit pas ces bêtes (404, liste vide)', async () => {
    const list = await http().get('/api/v1/animals').set(bearer(moussa)).expect(200);
    const id = list.body.items[0].id as string;
    const farmId = list.body.items[0].farmId as string;
    await http().get(`/api/v1/animals/${id}`).set(bearer(awa)).expect(404);
    const filtered = await http()
      .get(`/api/v1/animals?farmId=${farmId}`)
      .set(bearer(awa))
      .expect(200);
    expect(filtered.body.total).toBe(0);
    await http().patch(`/api/v1/animals/${id}`).set(bearer(awa)).send({ name: 'X' }).expect(404);
    await http().post(`/api/v1/animals/${id}/stolen`).set(bearer(awa)).expect(404);
  });

  it('passeport complet : identité, propriétaire, carnet', async () => {
    const list = await http().get('/api/v1/animals?q=teranga').set(bearer(moussa)).expect(200);
    const res = await http()
      .get(`/api/v1/animals/${list.body.items[0].id}`)
      .set(bearer(moussa))
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Teranga',
      owner: { fullName: 'Moussa Ndiaye', phone: '+221770000001' },
      farm: { name: 'Ferme Keur Moussa', region: 'Thiès' },
      canManage: true,
    });
    expect(res.body.rfid).toMatch(/^\d{15}$/);
    expect(res.body.healthRecords.length).toBeGreaterThanOrEqual(3);
  });

  it('l’équipe voit toutes les bêtes ; identifiant invalide = 404', async () => {
    const res = await http().get('/api/v1/animals?limit=200').set(bearer(admin)).expect(200);
    expect(res.body.total).toBeGreaterThanOrEqual(16);
    await http().get('/api/v1/animals/pas-un-uuid').set(bearer(admin)).expect(404);
  });
});

describe('cheptel : écriture', () => {
  it('l’éleveur ajoute une bête dans sa ferme ; champs vérifiés', async () => {
    const a = await newAnimal(moussa, { name: 'Ndella', birthDate: '2025-03-01' });
    expect(a).toMatchObject({
      farmName: 'Ferme Keur Moussa',
      lifeStatus: 'active',
      canManage: true,
    });
    await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: '', species: 'chat', breed: 'x', sex: 'female' })
      .expect(400);
    await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({
        name: 'Futur',
        species: 'ovin',
        breed: 'Ladoum',
        sex: 'male',
        birthDate: '2999-01-01',
      })
      .expect(400);
  });

  it('filiation : la mère doit être une femelle de la même ferme', async () => {
    const mother = await newAnimal(moussa, { name: 'Mère', sex: 'female' });
    const father = await newAnimal(moussa, { name: 'Père', sex: 'male' });
    const child = await newAnimal(moussa, { name: 'Petit', damId: mother.id, sireId: father.id });
    const res = await http().get(`/api/v1/animals/${child.id}`).set(bearer(moussa)).expect(200);
    expect(res.body.dam).toMatchObject({ name: 'Mère' });
    const bad = await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: 'X', species: 'ovin', breed: 'L', sex: 'male', damId: father.id })
      .expect(400);
    expect(bad.body.code).toBe('invalid_parent');
  });

  it('puce RFID unique : doublon refusé (409)', async () => {
    const rfid = `9990${Date.now()}`.slice(0, 15).padEnd(15, '0');
    await newAnimal(moussa, { name: 'Puce A', rfid });
    const res = await http()
      .post('/api/v1/animals')
      .set(bearer(moussa))
      .send({ name: 'Puce B', species: 'ovin', breed: 'L', sex: 'male', rfid })
      .expect(409);
    expect(res.body.code).toBe('rfid_taken');
  });

  it('un membre ou un autre éleveur ne peut pas ajouter dans la ferme d’autrui', async () => {
    const farm = await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Keur Moussa' } });
    await http()
      .post('/api/v1/animals')
      .set(bearer(awa))
      .send({ farmId: farm.id, name: 'X', species: 'ovin', breed: 'L', sex: 'male' })
      .expect(403);
  });

  it('photo : image vérifiée par son contenu, servie avec contrôle d’accès', async () => {
    const a = await newAnimal(moussa, { name: 'Photo' });
    const ok = await http()
      .post(`/api/v1/animals/${a.id}/photo`)
      .set(bearer(moussa))
      .attach('photo', PNG, { filename: 'p.png', contentType: 'image/png' })
      .expect(200);
    expect(ok.body.photoUrl).toMatch(new RegExp(`^/animals/${a.id}/photo\\?v=`));
    const fake = await http()
      .post(`/api/v1/animals/${a.id}/photo`)
      .set(bearer(moussa))
      .attach('photo', Buffer.from('<script>alert(1)</script>'), {
        filename: 'x.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(fake.body.code).toBe('photo_invalid');
    const img = await http().get(`/api/v1/animals/${a.id}/photo`).set(bearer(moussa)).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    await http().get(`/api/v1/animals/${a.id}/photo`).set(bearer(awa)).expect(404);
    await http().get(`/api/v1/animals/${a.id}/photo`).expect(401);
  });

  it('RG-12 : déclaration de vol, tracée, puis bête retrouvée', async () => {
    const a = await newAnimal(moussa, { name: 'Volée' });
    const res = await http().post(`/api/v1/animals/${a.id}/stolen`).set(bearer(moussa)).expect(200);
    expect(res.body.lifeStatus).toBe('stolen');
    expect(res.body.stolenAt).toBeTruthy();
    const again = await http()
      .post(`/api/v1/animals/${a.id}/stolen`)
      .set(bearer(moussa))
      .expect(409);
    expect(again.body.code).toBe('animal_not_active');
    const audit = await prisma.auditLog.count({
      where: { entity: 'animal', entityId: a.id, action: 'animal.declared_stolen' },
    });
    expect(audit).toBe(1);
    // L'équipe retrouve la bête dans le registre des vols
    const stolen = await http()
      .get('/api/v1/animals?lifeStatus=stolen')
      .set(bearer(admin))
      .expect(200);
    expect(stolen.body.items.map((x: { id: string }) => x.id)).toContain(a.id);
    const back = await http()
      .post(`/api/v1/animals/${a.id}/recovered`)
      .set(bearer(moussa))
      .expect(200);
    expect(back.body.lifeStatus).toBe('active');
  });

  it('carnet sanitaire : ajout d’un soin, date future refusée pour un soin fait', async () => {
    const a = await newAnimal(moussa, { name: 'Carnet' });
    const rec = await http()
      .post(`/api/v1/animals/${a.id}/health-records`)
      .set(bearer(moussa))
      .send({ type: 'vaccine', label: 'Vaccin PPR' })
      .expect(201);
    expect(rec.body.doneAt).toBeTruthy();
    await http()
      .post(`/api/v1/animals/${a.id}/health-records`)
      .set(bearer(moussa))
      .send({ type: 'vaccine', label: 'Rappel', doneAt: '2999-01-01' })
      .expect(400);
    const due = await http()
      .post(`/api/v1/animals/${a.id}/health-records`)
      .set(bearer(moussa))
      .send({ type: 'deworming', label: 'Vermifuge', dueAt: '2027-01-15' })
      .expect(201);
    expect(due.body.doneAt).toBeNull();
  });
});

describe('éleveurs (équipe)', () => {
  it('réservé à l’équipe : un éleveur reçoit 403', async () => {
    await http().get('/api/v1/breeders').set(bearer(moussa)).expect(403);
    await http()
      .post('/api/v1/breeders')
      .set(bearer(moussa))
      .send({ fullName: 'X Y', phone: '761111111', farm: { name: 'F', region: 'Thiès' } })
      .expect(403);
  });

  it('liste avec recherche par nom, téléphone ou ferme', async () => {
    const res = await http().get('/api/v1/breeders?q=keur').set(bearer(admin)).expect(200);
    expect(res.body.items[0].fullName).toBe('Moussa Ndiaye');
    // 14 bêtes du seed + celles ajoutées par les tests précédents (supprimées à la fin)
    expect(res.body.items[0].animalCount).toBeGreaterThanOrEqual(14);
    const byPhone = await http().get('/api/v1/breeders?q=78 000').set(bearer(admin)).expect(200);
    expect(byPhone.body.items[0].fullName).toBe('Awa Sow');
  });

  it('inscription, doublon de numéro, suspension qui coupe les sessions', async () => {
    const phone = `76${String(Date.now()).slice(-7)}`;
    const res = await http()
      .post('/api/v1/breeders')
      .set(bearer(admin))
      .send({
        fullName: 'Ibrahima Fall',
        phone,
        language: 'wo',
        farm: { name: 'Ferme Fall', region: 'Kaolack', commune: 'Ndoffane' },
      })
      .expect(201);
    createdUsers.push(res.body.id);
    expect(res.body).toMatchObject({
      phone: `+221${phone}`,
      farms: [{ name: 'Ferme Fall', region: 'Kaolack', animalCount: 0 }],
    });
    const dup = await http()
      .post('/api/v1/breeders')
      .set(bearer(admin))
      .send({ fullName: 'Autre', phone, farm: { name: 'Ferme B', region: 'Thiès' } })
      .expect(409);
    expect(dup.body.code).toBe('phone_taken');
    await http()
      .post('/api/v1/breeders')
      .set(bearer(admin))
      .send({ fullName: 'Autre', phone: '761111112', farm: { name: 'Ferme B', region: 'Paris' } })
      .expect(400);

    // Le nouvel éleveur se connecte, puis est suspendu : son jeton cesse aussitôt de fonctionner.
    const token = await tokenForUser(res.body.id, 'breeder_owner');
    await http().get('/api/v1/farms').set(bearer(token)).expect(200);
    await http()
      .patch(`/api/v1/breeders/${res.body.id}`)
      .set(bearer(admin))
      .send({ status: 'suspended' })
      .expect(200);
    await http().get('/api/v1/farms').set(bearer(token)).expect(401);
  });

  it('exploitation : le propriétaire la modifie, un autre éleveur non', async () => {
    const farm = await prisma.farm.findFirstOrThrow({ where: { name: 'Ferme Awa Sow' } });
    await http()
      .patch(`/api/v1/farms/${farm.id}`)
      .set(bearer(moussa))
      .send({ commune: 'X' })
      .expect(404);
    const res = await http()
      .patch(`/api/v1/farms/${farm.id}`)
      .set(bearer(awa))
      .send({ commune: 'Dahra' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Ferme Awa Sow', commune: 'Dahra', isOwner: true });
  });
});
