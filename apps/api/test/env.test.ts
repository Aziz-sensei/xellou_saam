import { describe, expect, it } from 'vitest';
import { validateEnv } from '../src/config/env.js';

const ok = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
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
  it('refuse les secrets de développement et la simulation SMS en production', () => {
    expect(() => validateEnv({ ...ok, NODE_ENV: 'production' })).toThrow(
      /JWT_ACCESS_SECRET[\s\S]*SMS_PROVIDER[\s\S]*COOKIE_SECURE/,
    );
  });
  it('refuse le mode test de connexion en production', () => {
    expect(() => validateEnv({ ...ok, NODE_ENV: 'production', DEV_LOGIN_ANY: 'true' })).toThrow(
      /DEV_LOGIN_ANY/,
    );
    expect(validateEnv(ok).DEV_LOGIN_ANY).toBe(false);
  });
  it('lit COOKIE_SECURE comme un booléen', () => {
    expect(validateEnv({ ...ok, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
    expect(validateEnv({ ...ok, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });
});
