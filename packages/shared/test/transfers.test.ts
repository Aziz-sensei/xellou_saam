import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  formatPassportCode,
  normalizePassportCode,
  ownerInitials,
  transferDoneSmsText,
  transferOfferSmsText,
  TRANSFER_RULES,
} from '../src/index.js';

describe('passeport et transfert (RG‑13)', () => {
  it('frais par défaut : 500 FCFA, réglables', () => {
    expect(TRANSFER_RULES.defaultFeeFcfa).toBe(500);
    expect(DEFAULT_SETTINGS.transferFeeFcfa).toBe(500);
  });

  it('code du passeport lisible et normalisé', () => {
    expect(formatPassportCode('3F9AC21B7D04')).toBe('3F9A C21B 7D04');
    expect(normalizePassportCode(' 3f9a c21b-7d04 ')).toBe('3F9AC21B7D04');
    expect(normalizePassportCode('3F9A')).toBeNull();
    expect(normalizePassportCode('ZZZZZZZZZZZZ')).toBeNull();
  });

  it('initiales seules, jamais le nom complet', () => {
    expect(ownerInitials('Moussa  Diop')).toBe('M. D.');
    expect(ownerInitials('awa')).toBe('A.');
  });

  it('SMS courts, en français, avec le montant et le lien', () => {
    const offer = transferOfferSmsText('Bouba', 'Moussa Diop', 500, 'https://x.sn/eleveur/achats');
    expect(offer).toContain('500 FCFA');
    expect(offer).toContain('https://x.sn/eleveur/achats');
    expect(offer.length).toBeLessThanOrEqual(200);
    const at = new Date('2026-12-07T10:00:00Z');
    expect(transferDoneSmsText('Bouba', 'buyer', at)).toContain('est à vous depuis le 07/12/2026');
    expect(transferDoneSmsText('Bouba', 'seller', at)).toContain('changé de propriétaire');
  });
});
