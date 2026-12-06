import { describe, expect, it } from 'vitest';
import {
  animalStatusFrom,
  formatDate,
  formatFcfa,
  formatTime,
  haversineKm,
  isInsideCircle,
} from '../src/index.js';

describe('géographie', () => {
  it('Dakar → Thiès ≈ 56 km à vol d’oiseau', () => {
    const d = haversineKm({ lat: 14.6928, lng: -17.4467 }, { lat: 14.791, lng: -16.9359 });
    expect(d).toBeGreaterThan(54);
    expect(d).toBeLessThan(58);
  });
  it('cercle de 200 m', () => {
    const c = { lat: 14.7, lng: -17.0 };
    expect(isInsideCircle({ lat: 14.7015, lng: -17.0 }, c, 200)).toBe(true); // ≈ 167 m
    expect(isInsideCircle({ lat: 14.702, lng: -17.0 }, c, 200)).toBe(false); // ≈ 222 m
  });
});

describe('état d’une bête', () => {
  it('urgent prime sur pas de signal, pas de signal prime sur à surveiller', () => {
    expect(animalStatusFrom(['strap_cut'], false)).toBe('alert');
    expect(animalStatusFrom(['low_battery'], false)).toBe('off');
    expect(animalStatusFrom(['low_battery'], true)).toBe('watch');
    expect(animalStatusFrom([], true)).toBe('ok');
  });
});

describe('formats locaux', () => {
  it('FCFA', () => {
    expect(formatFcfa(25200)).toBe('25\u00a0200\u00a0FCFA');
  });
  it('date et heure de Dakar', () => {
    const d = new Date('2026-12-06T21:05:00Z');
    expect(formatDate(d)).toBe('06/12/2026');
    expect(formatTime(d)).toBe('21:05');
  });
});
