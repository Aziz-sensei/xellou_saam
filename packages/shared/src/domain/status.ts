/**
 * Vocabulaire commun de la plateforme.
 * Principe KISS (docs/05) : chaque état est toujours affiché avec une icône, un mot et une couleur.
 */

/** État d'une bête, tel que vu par l'éleveur. */
export const ANIMAL_STATUSES = ['ok', 'watch', 'alert', 'off'] as const;
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number];

/** Sévérité d'une alerte (hiérarchie proposée dans docs/01 §8.3). */
export const ALERT_SEVERITIES = ['critical', 'high', 'medium', 'info'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_TYPES = [
  'strap_cut', // RG-05 sabotage de la sangle
  'clasp_forced', // RG-06 ouverture frauduleuse du fermoir
  'critical_health', // RG-03 fièvre prolongée + mouvement quasi nul
  'vet_needed', // RG-02 fièvre + chute de rumination
  'fever', // RG-01
  'geofence_exit', // RG-10
  'rumination_drop', // RG-02
  'low_battery', // RG-11
  'offline', // collier silencieux (docs/02 §6.4)
  'health_reminder', // RG-14
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITY_BY_TYPE: Record<AlertType, AlertSeverity> = {
  strap_cut: 'critical',
  clasp_forced: 'critical',
  critical_health: 'critical',
  vet_needed: 'high',
  fever: 'high',
  geofence_exit: 'high',
  rumination_drop: 'medium',
  low_battery: 'medium',
  offline: 'medium',
  health_reminder: 'info',
};

const SEVERITY_RANK: Record<AlertSeverity, number> = { critical: 0, high: 1, medium: 2, info: 3 };

/** Trie du plus grave au moins grave. */
export function compareSeverity(a: AlertSeverity, b: AlertSeverity): number {
  return SEVERITY_RANK[a] - SEVERITY_RANK[b];
}

/** État d'une bête déduit de ses alertes ouvertes et de la connexion de son collier. */
export function animalStatusFrom(
  openAlerts: readonly AlertType[],
  collarOnline: boolean,
): AnimalStatus {
  const severities = openAlerts.map((t) => ALERT_SEVERITY_BY_TYPE[t]);
  if (severities.some((s) => s === 'critical' || s === 'high')) return 'alert';
  if (!collarOnline) return 'off';
  if (severities.some((s) => s === 'medium')) return 'watch';
  return 'ok';
}

/** Langues de la plateforme (CDC §8, §9B). Codes ISO 639 ; Sérère = 639-3 « srr ». */
export const LANGUAGES = [
  { code: 'wo', name: 'Wolof' },
  { code: 'ff', name: 'Pulaar' },
  { code: 'srr', name: 'Seereer' },
  { code: 'fr', name: 'Français' },
] as const;
export type LanguageCode = (typeof LANGUAGES)[number]['code'];
