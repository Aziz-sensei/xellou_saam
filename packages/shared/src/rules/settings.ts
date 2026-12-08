/**
 * Paramètres réglables par l'équipe (écran A10, lot 9). Valeurs par défaut = cahier des charges
 * (ou valeurs proposées déjà documentées) ; chaque réglage a des bornes de sécurité et chaque
 * changement est inscrit au journal d'audit. Le Web et l'API lisent la même définition.
 */
import { BILLING_RULES } from './billing.js';
import { FLEET_RULES } from './fleet.js';
import { HEALTH_THRESHOLDS } from './health.js';
import { TRANSFER_RULES } from './transfers.js';

export type SettingGroup = 'health' | 'collar' | 'billing';

interface NumberSetting {
  kind: 'number';
  group: SettingGroup;
  default: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  /** Référence de la règle d'origine (cahier des charges ou docs). */
  ref: string;
}
interface DaysListSetting {
  kind: 'days';
  group: SettingGroup;
  default: readonly number[];
  min: number;
  max: number;
  maxItems: number;
  ref: string;
}

export const SETTINGS = {
  feverTempC: {
    kind: 'number', group: 'health', default: HEALTH_THRESHOLDS.feverTempC,
    min: 38.5, max: 41.5, step: 0.1, unit: '°C', ref: 'RG‑01',
  },
  feverMinDurationMin: {
    kind: 'number', group: 'health', default: HEALTH_THRESHOLDS.feverMinDurationMin,
    min: 10, max: 240, step: 5, unit: 'min', ref: 'RG‑01',
  },
  ruminationDropPct: {
    kind: 'number', group: 'health', default: HEALTH_THRESHOLDS.ruminationDropPct,
    min: 10, max: 80, step: 5, unit: '%', ref: 'RG‑02',
  },
  immobileActivityMax: {
    kind: 'number', group: 'health', default: FLEET_RULES.immobileActivityMax,
    min: 5, max: 40, step: 1, unit: '/100', ref: 'RG‑03',
  },
  lowBatteryPct: {
    kind: 'number', group: 'collar', default: HEALTH_THRESHOLDS.lowBatteryPct,
    min: 5, max: 50, step: 1, unit: '%', ref: 'RG‑11',
  },
  degradedAfterDaysPastDue: {
    kind: 'number', group: 'billing', default: BILLING_RULES.degradedAfterDaysPastDue,
    min: 1, max: 30, step: 1, unit: 'j', ref: 'RG‑17',
  },
  suspendedAfterDaysPastDue: {
    kind: 'number', group: 'billing', default: BILLING_RULES.suspendedAfterDaysPastDue,
    min: 2, max: 60, step: 1, unit: 'j', ref: 'RG‑17',
  },
  reminderDaysLeft: {
    kind: 'days', group: 'billing', default: BILLING_RULES.reminderDaysLeft,
    min: -10, max: 15, maxItems: 6, ref: 'R‑12',
  },
  transferFeeFcfa: {
    kind: 'number', group: 'billing', default: TRANSFER_RULES.defaultFeeFcfa,
    min: 100, max: 10000, step: 100, unit: 'FCFA', ref: 'RG‑13',
  },
} as const satisfies Record<string, NumberSetting | DaysListSetting>;

export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export type Settings = {
  [K in SettingKey]: (typeof SETTINGS)[K] extends { kind: 'days' } ? number[] : number;
};

export const DEFAULT_SETTINGS: Settings = Object.fromEntries(
  SETTING_KEYS.map((k) => [k, SETTINGS[k].kind === 'days' ? [...SETTINGS[k].default] : SETTINGS[k].default]),
) as Settings;

/** Vérifie un réglage complet ; renvoie les erreurs par champ (vide si tout va bien). */
export function settingsErrors(s: Settings): { field: SettingKey; message: string }[] {
  const out: { field: SettingKey; message: string }[] = [];
  for (const k of SETTING_KEYS) {
    const def = SETTINGS[k];
    const v = s[k];
    if (def.kind === 'number') {
      if (typeof v !== 'number' || !Number.isFinite(v)) out.push({ field: k, message: 'Nombre attendu' });
      else if (v < def.min || v > def.max) out.push({ field: k, message: `Entre ${def.min} et ${def.max}` });
    } else {
      const list = v as number[];
      if (!Array.isArray(list) || !list.length || list.length > def.maxItems) {
        out.push({ field: k, message: `De 1 à ${def.maxItems} rappels` });
      } else if (list.some((d) => !Number.isInteger(d) || d < def.min || d > def.max)) {
        out.push({ field: k, message: `Jours entre ${def.min} et ${def.max}` });
      } else if (new Set(list).size !== list.length) {
        out.push({ field: k, message: 'Un même jour en double' });
      }
    }
  }
  if (s.suspendedAfterDaysPastDue <= s.degradedAfterDaysPastDue) {
    out.push({ field: 'suspendedAfterDaysPastDue', message: 'La coupure doit venir après le mode réduit' });
  }
  return out;
}

/** Rappels triés du plus tôt au plus tard (J‑5, J‑2, J0, J+3). */
export const sortReminderDays = (days: readonly number[]) => [...days].sort((a, b) => b - a);
