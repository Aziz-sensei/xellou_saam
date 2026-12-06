import { describe, expect, it } from 'vitest';
import {
  ageInMonths,
  alertAction,
  BREEDS,
  HERD_RULES,
  isCollarOnline,
  SPECIES,
} from '../src/index.js';

const now = new Date('2026-12-06T12:00:00Z');

describe('collier en ligne', () => {
  it('en ligne si une mesure est arrivée dans le délai', () => {
    expect(isCollarOnline(new Date(now.getTime() - 30 * 60_000), now)).toBe(true);
    expect(
      isCollarOnline(new Date(now.getTime() - HERD_RULES.collarOfflineAfterMin * 60_000), now),
    ).toBe(true);
  });
  it('hors ligne au-delà du délai ou sans aucune mesure', () => {
    expect(isCollarOnline(new Date(now.getTime() - 3 * 3600_000), now)).toBe(false);
    expect(isCollarOnline(null, now)).toBe(false);
  });
});

describe('âge', () => {
  it('compte les mois révolus', () => {
    expect(ageInMonths(new Date('2025-12-06T00:00:00Z'), now)).toBe(12);
    expect(ageInMonths(new Date('2025-12-07T00:00:00Z'), now)).toBe(11);
    expect(ageInMonths(new Date('2026-11-20T00:00:00Z'), now)).toBe(0);
  });
  it('inconnu si absent ou dans le futur', () => {
    expect(ageInMonths(null, now)).toBeNull();
    expect(ageInMonths(new Date('2027-01-01T00:00:00Z'), now)).toBeNull();
  });
});

describe('cheptel', () => {
  it('propose des races pour chaque espèce', () => {
    for (const s of SPECIES) expect(BREEDS[s].length).toBeGreaterThan(0);
  });
  it('une action simple par alerte', () => {
    expect(alertAction('strap_cut')).toBe('locate');
    expect(alertAction('critical_health')).toBe('callVet');
    expect(alertAction('low_battery')).toBe('check');
  });
});
