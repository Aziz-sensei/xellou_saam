/**
 * Cheptel et passeport (M3) — CDC §5, §9A ; docs/01 RG-12.
 */
import type { AlertType } from '../domain/status.js';

export const SPECIES = ['ovin', 'bovin', 'caprin'] as const;
export type Species = (typeof SPECIES)[number];

export const SEXES = ['female', 'male'] as const;
export type Sex = (typeof SEXES)[number];

/** Statut du passeport (RG-12), distinct de l'état de santé. */
export const LIFE_STATUSES = ['active', 'stolen', 'sold', 'dead'] as const;
export type LifeStatus = (typeof LIFE_STATUSES)[number];

export const HEALTH_RECORD_TYPES = [
  'vaccine',
  'deworming',
  'treatment',
  'weighing',
  'exam',
] as const;
export type HealthRecordType = (typeof HEALTH_RECORD_TYPES)[number];

/** Races courantes au Sénégal, proposées à la saisie (la saisie libre reste possible). */
export const BREEDS: Record<Species, readonly string[]> = {
  ovin: ['Ladoum', 'Touabire', 'Peul-peul', 'Bali-bali'],
  bovin: ['Zébu Gobra', 'Ndama', 'Djakoré', 'Métis'],
  caprin: ['Chèvre du Sahel', 'Chèvre rousse', 'Djallonké'],
};

export const HERD_RULES = {
  /**
   * Collier considéré « hors ligne » sans mesure reçue depuis ce délai.
   * Valeur proposée (docs/02 §6.4 : délai paramétrable, réglable au lot 9).
   */
  collarOfflineAfterMin: 120,
  /** Photo d'une bête : formats et taille acceptés. */
  photoMaxBytes: 5 * 1024 * 1024,
  photoMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

/** Alertes « ouvertes » = encore à traiter. */
export const OPEN_ALERT_STATUSES = ['new', 'in_progress'] as const;

/** Le collier a-t-il donné des nouvelles récemment ? */
export function isCollarOnline(lastSeenAt: Date | null | undefined, now: Date): boolean {
  if (!lastSeenAt) return false;
  return now.getTime() - lastSeenAt.getTime() <= HERD_RULES.collarOfflineAfterMin * 60_000;
}

/** Âge en mois révolus (null si la date de naissance est inconnue ou dans le futur). */
export function ageInMonths(birthDate: Date | null | undefined, now: Date): number | null {
  if (!birthDate || birthDate.getTime() > now.getTime()) return null;
  let months =
    (now.getUTCFullYear() - birthDate.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - birthDate.getUTCMonth());
  if (now.getUTCDate() < birthDate.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

/**
 * Ce que l'éleveur doit faire pour une alerte (règle KISS n°1 : une action, pas un diagnostic).
 * locate : aller voir où est la bête ; callVet : appeler le vétérinaire ; check : vérifier le collier.
 */
export function alertAction(type: AlertType): 'locate' | 'callVet' | 'check' {
  switch (type) {
    case 'strap_cut':
    case 'clasp_forced':
    case 'geofence_exit':
      return 'locate';
    case 'critical_health':
    case 'vet_needed':
    case 'fever':
    case 'rumination_drop':
      return 'callVet';
    default:
      return 'check';
  }
}

/** Les 14 régions administratives du Sénégal. */
export const SENEGAL_REGIONS = [
  'Dakar',
  'Diourbel',
  'Fatick',
  'Kaffrine',
  'Kaolack',
  'Kédougou',
  'Kolda',
  'Louga',
  'Matam',
  'Saint-Louis',
  'Sédhiou',
  'Tambacounda',
  'Thiès',
  'Ziguinchor',
] as const;
