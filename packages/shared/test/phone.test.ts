import { describe, expect, it } from 'vitest';
import {
  formatSenegalPhone,
  isSenegalMobile,
  isStaffRole,
  maskSenegalPhone,
  normalizeSenegalPhone,
} from '../src/index.js';

describe('numéros sénégalais', () => {
  it.each([
    ['77 000 00 01', '+221770000001'],
    ['770000001', '+221770000001'],
    ['+221 77 000 00 01', '+221770000001'],
    ['00221770000001', '+221770000001'],
    ['221770000001', '+221770000001'],
    ['78-123-45-67', '+221781234567'],
    ['33 821 00 00', '+221338210000'],
  ])('« %s » → %s', (input, out) => {
    expect(normalizeSenegalPhone(input)).toBe(out);
  });
  it.each(['', '77000000', '7700000012', '990000001', '+33612345678', 'abc'])(
    'refuse « %s »',
    (input) => {
      expect(normalizeSenegalPhone(input)).toBeNull();
    },
  );
  it('seuls les mobiles reçoivent des SMS', () => {
    expect(isSenegalMobile('+221770000001')).toBe(true);
    expect(isSenegalMobile('+221338210000')).toBe(false);
  });
  it('affichage lisible et masqué', () => {
    expect(formatSenegalPhone('+221770000001')).toBe('77 000 00 01');
    expect(maskSenegalPhone('+221770000001')).toBe('77 ••• •• 01');
  });
});

describe('rôles', () => {
  it('distingue équipe et éleveurs', () => {
    expect(isStaffRole('super_admin')).toBe(true);
    expect(isStaffRole('breeder_owner')).toBe(false);
  });
});
