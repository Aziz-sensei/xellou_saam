/**
 * Crée le premier compte Super Admin (ou réinitialise le mot de passe d'un compte de l'équipe).
 * Indispensable en production, où les données de démonstration sont interdites (docs/07).
 *
 *   npx tsx scripts/create-admin.ts --email direction@exemple.sn --name "Prénom Nom"
 *   npx tsx scripts/create-admin.ts --email direction@exemple.sn --reset-password
 *
 * Le mot de passe est tiré au hasard et affiché UNE seule fois ; la double authentification
 * est demandée à la première connexion. L'opération est inscrite au journal d'audit.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/crypto.js';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    'reset-password': { type: 'boolean', default: false },
  },
});

const email = values.email?.trim().toLowerCase();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Indiquez une adresse e-mail valide : --email direction@exemple.sn');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
// 18 caractères lisibles (sans 0/O ni 1/l), environ 100 bits d'entropie.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const password = [...randomBytes(18)].map((b) => ALPHABET[b % ALPHABET.length]).join('');

try {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
  if (values['reset-password']) {
    if (!existing) throw new Error(`Aucun compte pour ${email}.`);
    if (existing.role.startsWith('breeder')) throw new Error('Ce script ne concerne que les comptes de l’équipe.');
    await prisma.$transaction([
      prisma.user.update({ where: { id: existing.id }, data: { passwordHash: await hashPassword(password), status: 'active' } }),
      prisma.session.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.auditLog.create({ data: { action: 'user.password_reset_cli', entity: 'user', entityId: existing.id } }),
    ]);
    console.log(`Mot de passe réinitialisé pour ${email} (sessions fermées).`);
  } else {
    if (existing) throw new Error(`Un compte existe déjà pour ${email} (utilisez --reset-password).`);
    const name = values.name?.trim();
    if (!name) throw new Error('Indiquez le nom : --name "Prénom Nom"');
    const user = await prisma.user.create({
      data: { email, fullName: name, role: 'super_admin', passwordHash: await hashPassword(password) },
    });
    await prisma.auditLog.create({ data: { action: 'user.created_cli', entity: 'user', entityId: user.id, data: { role: 'super_admin' } } });
    console.log(`Compte Super Admin créé pour ${name} <${email}>.`);
  }
  console.log(`Mot de passe (affiché une seule fois) : ${password}`);
  console.log('À la première connexion, la double authentification sera demandée.');
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
