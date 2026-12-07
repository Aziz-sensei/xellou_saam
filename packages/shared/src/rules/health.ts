/**
 * Règles de santé — CDC §3, §9B, §10.
 * RG-01 fièvre : T° > 39,5 °C pendant plus de 30 min.
 * RG-02 rumination : chute > 30 % ; alerte vétérinaire si chute > 30 % ET fièvre.
 * RG-03 critique : fièvre prolongée ET mouvement quasi nul.
 * Le seuil de « mouvement quasi nul » n'est pas chiffré dans le CDC : il est fourni par l'appelant.
 */
import type { AlertType } from '../domain/status.js';

export const HEALTH_THRESHOLDS = {
  feverTempC: 39.5,
  feverMinDurationMin: 30,
  ruminationDropPct: 30,
  lowBatteryPct: 15,
} as const;

export interface TempSample {
  /** Horodatage de la mesure (côté collier), en millisecondes. */
  ts: number;
  tempC: number;
}

/**
 * Durée (min) de l'épisode de fièvre en cours à la fin de la série, 0 si aucun.
 * Un trou de données plus long que `maxGapMin` interrompt l'épisode (on ne suppose pas la fièvre).
 */
export function currentFeverDurationMin(
  samples: readonly TempSample[],
  maxGapMin = 15,
  feverTempC: number = HEALTH_THRESHOLDS.feverTempC,
): number {
  const sorted = [...samples].sort((a, b) => a.ts - b.ts);
  let start: number | null = null;
  let last: number | null = null;
  for (const s of sorted) {
    const gapTooLong = last !== null && (s.ts - last) / 60_000 > maxGapMin;
    if (s.tempC > feverTempC) {
      if (start === null || gapTooLong) start = s.ts;
      last = s.ts;
    } else {
      start = null;
      last = null;
    }
  }
  return start !== null && last !== null ? (last - start) / 60_000 : 0;
}

/** RG-01 */
export function hasFever(samples: readonly TempSample[], maxGapMin = 15): boolean {
  return currentFeverDurationMin(samples, maxGapMin) > HEALTH_THRESHOLDS.feverMinDurationMin;
}

/** Chute de rumination en % par rapport à la référence habituelle de la bête (0 si hausse). */
export function ruminationDropPct(currentMin: number, baselineMin: number): number {
  if (baselineMin <= 0) return 0;
  return Math.max(0, ((baselineMin - currentMin) / baselineMin) * 100);
}

export interface HealthInput {
  fever: boolean;
  ruminationDropPct: number;
  /** Mouvement quasi nul (seuil à définir, voir docs/03). */
  immobile: boolean;
}

/** Alerte de santé la plus grave à lever, ou null (RG-01, RG-02, RG-03). */
export function evaluateHealth(
  { fever, ruminationDropPct: drop, immobile }: HealthInput,
  ruminationDropThresholdPct: number = HEALTH_THRESHOLDS.ruminationDropPct,
): AlertType | null {
  const ruminationDrop = drop > ruminationDropThresholdPct;
  if (fever && immobile) return 'critical_health';
  if (fever && ruminationDrop) return 'vet_needed';
  if (fever) return 'fever';
  if (ruminationDrop) return 'rumination_drop';
  return null;
}

/** RG-11 */
export function isLowBattery(batteryPct: number, thresholdPct: number = HEALTH_THRESHOLDS.lowBatteryPct): boolean {
  return batteryPct < thresholdPct;
}
