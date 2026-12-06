import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  randomDigits,
  verifyPassword,
  DUMMY_PASSWORD_HASH,
} from '../src/auth/crypto.js';
import { base32Decode, base32Encode, totpAt, verifyTotp } from '../src/auth/totp.js';

describe('mots de passe (scrypt)', () => {
  it('vérifie le bon mot de passe et refuse le mauvais', async () => {
    const h = await hashPassword('Teranga-2026!');
    expect(h.startsWith('scrypt$16384$8$1$')).toBe(true);
    expect(await verifyPassword('Teranga-2026!', h)).toBe(true);
    expect(await verifyPassword('teranga-2026!', h)).toBe(false);
  });
  it('deux empreintes du même mot de passe diffèrent (sel aléatoire)', async () => {
    expect(await hashPassword('x')).not.toBe(await hashPassword('x'));
  });
  it('l’empreinte factice ne valide rien', async () => {
    expect(await verifyPassword('', DUMMY_PASSWORD_HASH)).toBe(false);
  });
});

describe('TOTP — vecteurs officiels RFC 6238 (SHA-1, 8 chiffres)', () => {
  const key = Buffer.from('12345678901234567890');
  it.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
  ])('t=%i → %s', (t, code) => {
    expect(totpAt(key, t * 1000, { digits: 8 })).toBe(code);
  });

  it('base32 aller-retour', () => {
    expect(base32Decode(base32Encode(key)).equals(key)).toBe(true);
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('tolère ±30 s et refuse au-delà', () => {
    const secret = base32Encode(key);
    const now = 1_700_000_000_000;
    const code = totpAt(key, now);
    expect(verifyTotp(secret, code, now)).not.toBeNull();
    expect(verifyTotp(secret, code, now + 30_000)).not.toBeNull();
    expect(verifyTotp(secret, code, now + 95_000)).toBeNull();
    expect(verifyTotp(secret, '12a456', now)).toBeNull();
  });
});

describe('chiffrement des secrets (AES-256-GCM)', () => {
  const k = 'a'.repeat(64);
  it('aller-retour', () => {
    expect(decryptSecret(encryptSecret('JBSWY3DPEHPK3PXP', k), k)).toBe('JBSWY3DPEHPK3PXP');
  });
  it('détecte une altération', () => {
    const enc = encryptSecret('secret', k);
    const tampered = enc.slice(0, -2) + (enc.endsWith('A') ? 'BB' : 'AA');
    expect(() => decryptSecret(tampered, k)).toThrow();
  });
  it('refuse une mauvaise clé', () => {
    expect(() => decryptSecret(encryptSecret('secret', k), 'b'.repeat(64))).toThrow();
  });
});

describe('codes SMS', () => {
  it('6 chiffres', () => {
    for (let i = 0; i < 50; i++) expect(randomDigits(6)).toMatch(/^\d{6}$/);
  });
});
