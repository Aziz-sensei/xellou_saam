import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/config/env.js';

const ok = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

/** Configuration en ligne complète (secrets générés pour le test). */
const online = {
  ...ok,
  NODE_ENV: 'production',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
  OTP_PEPPER: 'y'.repeat(24),
  TOTP_ENC_KEY: 'a'.repeat(64),
  INGEST_KEY: 'z'.repeat(32),
  PAYMENT_WEBHOOK_SECRET: 'w'.repeat(32),
  COOKIE_SECURE: 'true',
  PUBLIC_WEB_URL: 'https://demo.xellou.test',
};

describe('configuration', () => {
  it('applique les valeurs par défaut', () => {
    expect(validateEnv(ok)).toMatchObject({ NODE_ENV: 'development', PORT: 3000 });
  });
  it('refuse une configuration incomplète avec un message clair', () => {
    expect(() => validateEnv({ REDIS_URL: ok.REDIS_URL })).toThrow(/DATABASE_URL/);
  });
  it('refuse une URL de base qui n’est pas PostgreSQL', () => {
    expect(() => validateEnv({ ...ok, DATABASE_URL: 'mysql://u:p@localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });
  it('en ligne : refuse un mode non déclaré, les secrets de développement et le cookie non sécurisé', () => {
    expect(() => validateEnv({ ...ok, NODE_ENV: 'production' })).toThrow(
      /APP_ENV[\s\S]*JWT_ACCESS_SECRET[\s\S]*COOKIE_SECURE[\s\S]*PUBLIC_WEB_URL/,
    );
    expect(() => validateEnv({ ...ok, APP_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
  it('production : SMS et paiement simulés interdits ; préproduction : autorisés', () => {
    expect(() => validateEnv({ ...online, APP_ENV: 'production' })).toThrow(/SMS_PROVIDER[\s\S]*PAYMENT_PROVIDER/);
    const staging = validateEnv({ ...online, APP_ENV: 'staging' });
    expect(staging).toMatchObject({ SMS_PROVIDER: 'dev', PAYMENT_PROVIDER: 'sandbox', API_DOCS: true });
  });
  it('documentation OpenAPI coupée par défaut en production', () => {
    expect(validateEnv(ok).API_DOCS).toBe(true);
    expect(validateEnv({ ...ok, API_DOCS: 'false' }).API_DOCS).toBe(false);
  });
  it('refuse le mode test de connexion en ligne', () => {
    expect(() => validateEnv({ ...online, APP_ENV: 'staging', DEV_LOGIN_ANY: 'true' })).toThrow(
      /DEV_LOGIN_ANY/,
    );
    expect(validateEnv(ok).DEV_LOGIN_ANY).toBe(false);
  });
  it('connexion de démonstration (DEMO_ANY_CODE) : permise en préproduction, refusée en production', () => {
    expect(validateEnv({ ...online, APP_ENV: 'staging', DEMO_ANY_CODE: 'true' }).DEMO_ANY_CODE).toBe(true);
    expect(() =>
      validateEnv({ ...online, APP_ENV: 'production', DEMO_ANY_CODE: 'true' }),
    ).toThrow(/DEMO_ANY_CODE/);
    expect(validateEnv(ok).DEMO_ANY_CODE).toBe(false);
  });
  it('lit COOKIE_SECURE comme un booléen', () => {
    expect(validateEnv({ ...ok, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(validateEnv({ ...ok, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });
});
