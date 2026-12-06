import 'reflect-metadata';
import 'dotenv/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RedisService } from '../src/redis/redis.service.js';
import { base32Decode, totpAt } from '../src/auth/totp.js';

const MOUSSA = '+221770000001';
const AWA = '+221780000002';
const UNKNOWN = '+221760009999';
const ADMIN = {
  email: 'admin@xellou.test',
  password: process.env.SEED_ADMIN_PASSWORD ?? 'XellouSam-dev-2026!',
};
const CSRF = { 'x-xellou-csrf': '1' };

let app: INestApplication;
let redis: RedisService;
let prisma: PrismaService;
const http = () => request(app.getHttpServer());

/** Remet à zéro les compteurs anti-abus et les codes en cours (tests relançables à volonté). */
async function resetAuthState() {
  const keys = await redis.client.keys('rl:*');
  const more = await redis.client.keys('otp:*');
  const sms = await redis.client.keys('dev:sms:*');
  const totp = await redis.client.keys('totp-used:*');
  const all = [...keys, ...more, ...sms, ...totp];
  if (all.length) await redis.client.del(...all);
}

async function lastSmsCode(phone: string): Promise<string | undefined> {
  const res = await http()
    .get(`/api/v1/auth/dev/sms/${encodeURIComponent(phone)}`)
    .expect(200);
  const text: string | undefined = res.body.messages[0]?.text;
  return text?.match(/(\d{6})/)?.[1];
}

async function loginBreeder(phone: string) {
  await http().post('/api/v1/auth/otp/request').send({ phone }).expect(202);
  const code = await lastSmsCode(phone);
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post('/api/v1/auth/otp/verify').send({ phone, code }).expect(200);
  return { agent, token: res.body.accessToken as string, body: res.body, headers: res.headers };
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app, []);
  await app.init();
  redis = app.get(RedisService);
  prisma = app.get(PrismaService);
});

afterAll(async () => {
  await app?.close();
});

beforeEach(resetAuthState);

describe('accès protégé', () => {
  it('sans jeton : 401 au format problem+json', async () => {
    const res = await http().get('/api/v1/farms').expect(401);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body.code).toBe('unauthorized');
  });
  it('jeton falsifié : 401', async () => {
    await http().get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi').expect(401);
  });
  it('les routes publiques restent publiques', async () => {
    await http().get('/api/v1/health').expect(200);
    await http().get('/api/v1/meta/rules').expect(200);
  });
});

describe('éleveur : téléphone + code SMS (simulé)', () => {
  it('parcours complet, quelle que soit la façon d’écrire le numéro', async () => {
    const req = await http()
      .post('/api/v1/auth/otp/request')
      .send({ phone: '77 000 00 01' })
      .expect(202);
    expect(req.body).toMatchObject({
      sent: true,
      devMode: true,
      expiresInSeconds: 300,
      resendInSeconds: 60,
    });

    const code = await lastSmsCode(MOUSSA);
    expect(code).toMatch(/^\d{6}$/);

    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ phone: MOUSSA, code: wrong })
      .expect(401);
    expect(bad.body).toMatchObject({ code: 'otp_invalid' });

    const ok = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ phone: '+221 77 000 00 01', code })
      .expect(200);
    expect(ok.body.user).toMatchObject({ fullName: 'Moussa Ndiaye', role: 'breeder_owner' });
    expect(ok.body.user.farms).toEqual([expect.objectContaining({ name: 'Ferme Keur Moussa' })]);
    const cookie = String(ok.headers['set-cookie']);
    expect(cookie).toMatch(/xs_rt=.+HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    // Usage unique : le même code ne sert pas deux fois
    await http().post('/api/v1/auth/otp/verify').send({ phone: MOUSSA, code }).expect(401);
  });

  it('numéro invalide : 400 ; numéro non inscrit : même réponse, aucun SMS', async () => {
    const bad = await http().post('/api/v1/auth/otp/request').send({ phone: '12345' }).expect(400);
    expect(bad.body.code).toBe('validation_failed');
    await http().post('/api/v1/auth/otp/request').send({ phone: UNKNOWN }).expect(202);
    expect(await lastSmsCode(UNKNOWN)).toBeUndefined();
  });

  it('renvoi trop rapide : 429 avec délai', async () => {
    await http().post('/api/v1/auth/otp/request').send({ phone: MOUSSA }).expect(202);
    const res = await http().post('/api/v1/auth/otp/request').send({ phone: MOUSSA }).expect(429);
    expect(res.body).toMatchObject({ code: 'otp_cooldown' });
  });

  it('5 mauvais codes : code bloqué', async () => {
    await http().post('/api/v1/auth/otp/request').send({ phone: AWA }).expect(202);
    const code = await lastSmsCode(AWA);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++)
      await http().post('/api/v1/auth/otp/verify').send({ phone: AWA, code: wrong }).expect(401);
    const locked = await http()
      .post('/api/v1/auth/otp/verify')
      .send({ phone: AWA, code: wrong })
      .expect(429);
    expect(locked.body.code).toBe('otp_locked');
    await http().post('/api/v1/auth/otp/verify').send({ phone: AWA, code }).expect(401); // le bon code ne marche plus
  });
});

describe('périmètre : chacun ne voit que ses bêtes', () => {
  it('Moussa voit sa ferme (14 bêtes), Awa la sienne (2), aucun n’accède aux comptes', async () => {
    const moussa = await loginBreeder(MOUSSA);
    const awa = await loginBreeder(AWA);
    const f1 = await http()
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${moussa.token}`)
      .expect(200);
    const f2 = await http()
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${awa.token}`)
      .expect(200);
    expect(f1.body).toEqual([
      expect.objectContaining({ name: 'Ferme Keur Moussa', animalCount: 14 }),
    ]);
    expect(f2.body).toEqual([expect.objectContaining({ name: 'Ferme Awa Sow', animalCount: 2 })]);
    const users = await http()
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${moussa.token}`)
      .expect(403);
    expect(users.body.code).toBe('forbidden');
  });
});

describe('sessions : renouvellement, vol de jeton, déconnexion', () => {
  it('renouvelle, détecte la réutilisation d’un ancien jeton et révoque tout', async () => {
    const { agent, headers } = await loginBreeder(MOUSSA);
    const oldCookie = String(headers['set-cookie']).split(';')[0]!;

    await agent.post('/api/v1/auth/refresh').expect(403); // sans en-tête anti-CSRF
    const r1 = await agent.post('/api/v1/auth/refresh').set(CSRF).expect(200);
    expect(r1.body.user.fullName).toBe('Moussa Ndiaye');
    await http()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${r1.body.accessToken}`)
      .expect(200);

    // Un voleur rejoue l'ancien cookie : refus, et toute la famille de sessions est révoquée
    const replay = await http()
      .post('/api/v1/auth/refresh')
      .set(CSRF)
      .set('Cookie', oldCookie)
      .expect(401);
    expect(replay.body.code).toBe('session_expired');
    await http()
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${r1.body.accessToken}`)
      .expect(401);
    await agent.post('/api/v1/auth/refresh').set(CSRF).expect(401);
  });

  it('la déconnexion invalide immédiatement le jeton d’accès', async () => {
    const { agent, token } = await loginBreeder(AWA);
    await http().get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    await agent.post('/api/v1/auth/logout').set(CSRF).expect(204);
    await http().get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
  });
});

describe('équipe : mot de passe + double authentification obligatoire', () => {
  beforeEach(async () => {
    await prisma.user.update({
      where: { email: ADMIN.email },
      data: { totpSecret: null, totpEnabledAt: null },
    });
  });

  it('activation à la première connexion, puis code demandé à chaque connexion', async () => {
    const bad = await http()
      .post('/api/v1/auth/staff/login')
      .send({ ...ADMIN, password: 'mauvais' })
      .expect(401);
    expect(bad.body.code).toBe('invalid_credentials');

    const step1 = await http().post('/api/v1/auth/staff/login').send(ADMIN).expect(200);
    expect(step1.body).toMatchObject({ mfa: 'enroll' });
    expect(step1.body.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(step1.body.otpauthUrl).toContain('otpauth://totp/Xellou%20Sam');
    const key = base32Decode(step1.body.secret);

    await http()
      .post('/api/v1/auth/staff/mfa')
      .send({ challengeId: step1.body.challengeId, code: '000000' })
      .expect(401);
    const code = totpAt(key, Date.now());
    const done = await http()
      .post('/api/v1/auth/staff/mfa')
      .send({ challengeId: step1.body.challengeId, code })
      .expect(200);
    expect(done.body.user).toMatchObject({ role: 'super_admin', mfaEnabled: true });

    const token = done.body.accessToken as string;
    const users = await http()
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(users.body.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(users.body)).not.toMatch(/password|totp/i); // aucune donnée secrète exposée
    const farms = await http()
      .get('/api/v1/farms')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(farms.body).toHaveLength(2);

    // Connexion suivante : 2FA déjà active ; le même code ne peut pas être rejoué
    const again = await http().post('/api/v1/auth/staff/login').send(ADMIN).expect(200);
    expect(again.body).toEqual({ mfa: 'totp', challengeId: expect.any(String) });
    const replay = await http()
      .post('/api/v1/auth/staff/mfa')
      .send({ challengeId: again.body.challengeId, code })
      .expect(401);
    expect(replay.body.code).toBe('mfa_invalid');
    const next = totpAt(key, Date.now() + 30_000);
    await http()
      .post('/api/v1/auth/staff/mfa')
      .send({ challengeId: again.body.challengeId, code: next })
      .expect(200);

    const secret = await prisma.user.findUnique({
      where: { email: ADMIN.email },
      select: { totpSecret: true },
    });
    expect(secret?.totpSecret?.startsWith('v1.')).toBe(true); // stocké chiffré
  });

  it('un éleveur ne peut pas utiliser la connexion de l’équipe', async () => {
    await http()
      .post('/api/v1/auth/staff/login')
      .send({ email: 'moussa@exemple.sn', password: 'x' })
      .expect(401);
  });

  it('blocage après 5 mots de passe faux', async () => {
    for (let i = 0; i < 5; i++) {
      await http()
        .post('/api/v1/auth/staff/login')
        .send({ ...ADMIN, password: `faux-${i}` })
        .expect(401);
    }
    const res = await http().post('/api/v1/auth/staff/login').send(ADMIN).expect(429);
    expect(res.body.code).toBe('account_locked');
  });
});
