import { describe, expect, it } from 'vitest';
import {
  currentFeverDurationMin,
  evaluateHealth,
  hasFever,
  isLowBattery,
  ruminationDropPct,
} from '../src/index.js';

const MIN = 60_000;
const series = (temps: number[], stepMin = 5) =>
  temps.map((tempC, k) => ({ ts: k * stepMin * MIN, tempC }));

describe('RG-01 fièvre : > 39,5 °C pendant plus de 30 min', () => {
  it('39,5 °C pile n’est pas de la fièvre', () => {
    expect(hasFever(series(Array(10).fill(39.5)))).toBe(false);
  });
  it('30 min exactement ne suffit pas, 35 min oui', () => {
    expect(hasFever(series(Array(7).fill(40)))).toBe(false); // 0 → 30 min
    expect(hasFever(series(Array(8).fill(40)))).toBe(true); // 0 → 35 min
  });
  it('une mesure normale remet le compteur à zéro', () => {
    const s = series([40, 40, 40, 40, 39, 40, 40, 40, 40]);
    expect(currentFeverDurationMin(s)).toBe(15);
    expect(hasFever(s)).toBe(false);
  });
  it('un trou de données trop long interrompt l’épisode', () => {
    const s = [
      { ts: 0, tempC: 40 },
      { ts: 10 * MIN, tempC: 40 },
      { ts: 50 * MIN, tempC: 40 },
      { ts: 55 * MIN, tempC: 40 },
    ];
    expect(currentFeverDurationMin(s)).toBe(5);
  });
  it('l’ordre des mesures n’a pas d’importance', () => {
    expect(hasFever(series(Array(8).fill(40)).reverse())).toBe(true);
  });
});

describe('RG-02 / RG-03 combinaison des signaux', () => {
  it('calcule la chute de rumination', () => {
    expect(ruminationDropPct(310, 500)).toBeCloseTo(38);
    expect(ruminationDropPct(600, 500)).toBe(0);
    expect(ruminationDropPct(100, 0)).toBe(0);
  });
  it('choisit l’alerte la plus grave', () => {
    expect(evaluateHealth({ fever: true, ruminationDropPct: 0, immobile: true })).toBe(
      'critical_health',
    );
    expect(evaluateHealth({ fever: true, ruminationDropPct: 31, immobile: false })).toBe(
      'vet_needed',
    );
    expect(evaluateHealth({ fever: true, ruminationDropPct: 30, immobile: false })).toBe('fever');
    expect(evaluateHealth({ fever: false, ruminationDropPct: 31, immobile: false })).toBe(
      'rumination_drop',
    );
    expect(evaluateHealth({ fever: false, ruminationDropPct: 10, immobile: true })).toBeNull();
  });
});

describe('RG-11 batterie faible < 15 %', () => {
  it('seuil strict', () => {
    expect(isLowBattery(14)).toBe(true);
    expect(isLowBattery(15)).toBe(false);
  });
});
