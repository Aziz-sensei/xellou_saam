/**
 * Codes à usage unique basés sur le temps — RFC 6238 (TOTP) / RFC 4226 (HOTP).
 * Compatible Google Authenticator, Microsoft Authenticator, FreeOTP… (SHA-1, 6 chiffres, 30 s).
 */
import { createHmac, randomBytes } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Caractère base32 invalide');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export interface TotpOptions {
  step?: number;
  digits?: number;
  algorithm?: 'sha1' | 'sha256' | 'sha512';
}

export function hotp(
  key: Buffer,
  counter: number,
  digits = 6,
  algorithm: TotpOptions['algorithm'] = 'sha1',
): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac(algorithm, key).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(bin).padStart(digits, '0');
}

export function totpAt(
  key: Buffer,
  timeMs: number,
  { step = 30, digits = 6, algorithm = 'sha1' }: TotpOptions = {},
): string {
  return hotp(key, Math.floor(timeMs / 1000 / step), digits, algorithm);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/**
 * Vérifie un code en tolérant ±window pas de 30 s (décalage d'horloge du téléphone).
 * Retourne le numéro de pas accepté (pour refuser la réutilisation d'un même code), ou null.
 */
export function verifyTotp(
  secretB32: string,
  code: string,
  nowMs = Date.now(),
  window = 1,
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const key = base32Decode(secretB32);
  const current = Math.floor(nowMs / 1000 / 30);
  for (let w = -window; w <= window; w++) {
    if (hotp(key, current + w) === code) return current + w;
  }
  return null;
}

export function otpauthUrl(issuer: string, account: string, secretB32: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret: secretB32,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
