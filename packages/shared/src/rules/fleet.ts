/**
 * Flotte de colliers et télémétrie (M4, M5) — CDC §2, §3, §5, §9B, §9C ; docs/02 §6.
 */
import { HEALTH_THRESHOLDS } from './health.js';
import { isCollarOnline } from './herd.js';

export const DEVICE_STATES = ['stock', 'active', 'maintenance', 'retired'] as const;
export type DeviceState = (typeof DEVICE_STATES)[number];

export const CLASP_STATES = ['locked', 'open', 'forced'] as const;
export type ClaspState = (typeof CLASP_STATES)[number];

/** Commandes envoyables depuis le Web (le déverrouillage du fermoir n'en fait pas partie : R-09). */
export const WEB_COMMANDS = ['led_on', 'led_off', 'voice'] as const;
export type WebCommand = (typeof WEB_COMMANDS)[number];

export const FLEET_RULES = {
  /**
   * Une commande non acquittée dans ce délai passe « expirée ».
   * Valeur proposée : en LoRaWAN classe A, la commande ne part qu'au message suivant du collier.
   */
  commandExpireAfterMin: 24 * 60,
  /** Durée du clignotement demandé depuis le Web (proposée). */
  ledDurationMin: 5,
  /** Fréquence de vérification des colliers silencieux (min). */
  offlineCheckEveryMin: 5,
  /**
   * « Mouvement quasi nul » (RG-03) : activité moyenne sous ce seuil (échelle 0–100)
   * sur la fenêtre ci-dessous. Valeurs proposées, non chiffrées dans le CDC (décision ouverte).
   */
  immobileActivityMax: 15,
  immobileWindowMin: 6 * 60,
  /** Fenêtre de calcul de la rumination comparée à la référence journalière (RG-02). */
  ruminationWindowMin: 24 * 60,
  /** Fenêtre lue pour mesurer la durée de fièvre (RG-01). */
  feverWindowMin: 3 * 60,
  /** Trou maximal entre deux mesures chaudes pour rester dans le même épisode de fièvre. */
  feverMaxGapMin: 45,
} as const;

/**
 * Bornes physiques d'une mesure (docs/02 §8) : en dehors, la mesure est rejetée et journalisée.
 * Une mesure peut arriver en retard (mémoire tampon du collier), pas venir du futur.
 */
export const TELEMETRY_LIMITS = {
  tempC: { min: 30, max: 45 },
  ruminationMin: { min: 0, max: 60 },
  activity: { min: 0, max: 100 },
  batteryPct: { min: 0, max: 100 },
  rssi: { min: -150, max: 0 },
  maxFutureMin: 5,
  maxAgeDays: 7,
} as const;

export interface TelemetrySample {
  ts: Date;
  lat?: number | null;
  lng?: number | null;
  tempC?: number | null;
  ruminationMin?: number | null;
  activity?: number | null;
  batteryPct?: number | null;
  rssi?: number | null;
}

/** Raisons de rejet, en clair pour le journal. Liste vide = mesure acceptée. */
export function telemetryProblems(s: TelemetrySample, now: Date): string[] {
  const out: string[] = [];
  const L = TELEMETRY_LIMITS;
  const inRange = (v: number | null | undefined, r: { min: number; max: number }) =>
    v === null || v === undefined || (Number.isFinite(v) && v >= r.min && v <= r.max);
  if (Number.isNaN(s.ts.getTime())) out.push('ts invalide');
  else {
    if (s.ts.getTime() - now.getTime() > L.maxFutureMin * 60_000) out.push('ts dans le futur');
    if (now.getTime() - s.ts.getTime() > L.maxAgeDays * 86_400_000) out.push('ts trop ancien');
  }
  if (!inRange(s.tempC, L.tempC)) out.push('température impossible');
  if (!inRange(s.ruminationMin, L.ruminationMin)) out.push('rumination impossible');
  if (!inRange(s.activity, L.activity)) out.push('activité impossible');
  if (!inRange(s.batteryPct, L.batteryPct)) out.push('batterie impossible');
  if (!inRange(s.rssi, L.rssi)) out.push('signal impossible');
  const hasLat = s.lat !== null && s.lat !== undefined;
  const hasLng = s.lng !== null && s.lng !== undefined;
  if (hasLat !== hasLng) out.push('position incomplète');
  else if (hasLat && hasLng) {
    if (!inRange(s.lat, { min: -90, max: 90 }) || !inRange(s.lng, { min: -180, max: 180 })) {
      out.push('position impossible');
    } else if (s.lat === 0 && s.lng === 0) out.push('position nulle (0, 0)');
  }
  return out;
}

/** Qualité du signal radio, pour l'affichage (seuils usuels LoRa / cellulaire). */
export type SignalLevel = 'good' | 'fair' | 'poor' | 'none';
export function signalLevel(rssi: number | null | undefined): SignalLevel {
  if (rssi === null || rssi === undefined) return 'none';
  if (rssi >= -90) return 'good';
  if (rssi >= -110) return 'fair';
  return 'poor';
}

export type DeviceIssue =
  | 'strap_cut'
  | 'clasp_forced'
  | 'offline'
  | 'low_battery'
  | 'sim_suspended'
  | 'never_seen';

/** Problèmes d'un collier en service, du plus grave au moins grave (supervision A5). */
export function deviceIssues(
  d: {
    state: DeviceState;
    lastSeenAt: Date | null;
    batteryPct: number | null;
    strapOk: boolean;
    claspState: ClaspState;
    simActive: boolean;
  },
  now: Date,
  lowBatteryPct: number = HEALTH_THRESHOLDS.lowBatteryPct,
): DeviceIssue[] {
  if (d.state !== 'active') return [];
  const out: DeviceIssue[] = [];
  if (!d.strapOk) out.push('strap_cut');
  if (d.claspState === 'forced') out.push('clasp_forced');
  if (!d.lastSeenAt) out.push('never_seen');
  else if (!isCollarOnline(d.lastSeenAt, now)) out.push('offline');
  if (d.batteryPct !== null && d.batteryPct < lowBatteryPct) {
    out.push('low_battery');
  }
  if (!d.simActive) out.push('sim_suspended');
  return out;
}

/** Plages proposées pour les courbes, et la taille des intervalles de regroupement. */
export const TELEMETRY_RANGES = {
  '24h': { hours: 24, bucketMin: 30 },
  '7d': { hours: 7 * 24, bucketMin: 3 * 60 },
  '30d': { hours: 30 * 24, bucketMin: 12 * 60 },
} as const;
export type TelemetryRange = keyof typeof TELEMETRY_RANGES;
