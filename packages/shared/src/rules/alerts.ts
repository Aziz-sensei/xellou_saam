/**
 * Traitement des alertes et notifications (M7, M10 — lot 6).
 * Workflow de statut proposé dans docs/01 §6 (A6) : nouvelle → en cours → résolue / fausse alerte.
 */
import type { AlertSeverity, AlertType } from '../domain/status.js';

export const ALERT_STATUS_LIST = ['new', 'in_progress', 'resolved', 'false_alarm'] as const;
export type AlertStatus = (typeof ALERT_STATUS_LIST)[number];

/** Passages de statut autorisés. Une alerte close peut être rouverte (elle repasse « en cours »). */
const TRANSITIONS: Record<AlertStatus, readonly AlertStatus[]> = {
  new: ['in_progress', 'resolved', 'false_alarm'],
  in_progress: ['resolved', 'false_alarm'],
  resolved: ['in_progress'],
  false_alarm: ['in_progress'],
};

export function canTransition(from: AlertStatus, to: AlertStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isClosedStatus(s: AlertStatus): boolean {
  return s === 'resolved' || s === 'false_alarm';
}

/** Escalader : monter d'un cran de sévérité (critique reste critique). */
export function escalatedSeverity(s: AlertSeverity): AlertSeverity {
  return s === 'info' ? 'medium' : s === 'medium' ? 'high' : 'critical';
}

/** Alertes de sabotage : l'éleveur peut dire « c'est moi qui ai retiré le collier » (fausse alerte). */
export const TAMPER_ALERTS: readonly AlertType[] = ['strap_cut', 'clasp_forced'];

export const NOTIFICATION_RULES = {
  /**
   * Canaux selon la sévérité (docs/02 §7). Valeur proposée, à valider :
   * SMS pour critique et haute (sabotage, santé grave, fièvre, sortie de zone — RG‑10 prévoit le SMS) ;
   * notification dans l'application pour toutes.
   */
  channels: {
    critical: ['in_app', 'sms'],
    high: ['in_app', 'sms'],
    medium: ['in_app'],
    info: ['in_app'],
  } as Record<AlertSeverity, readonly ('in_app' | 'sms')[]>,
  /** Regroupement : les SMS en attente d'un même destinataire partent ensemble, toutes les 10 s. */
  smsFlushEverySec: 10,
  /** Un SMS de rappel contient au plus 3 noms de bêtes, puis « et N autres ». */
  maxNamesPerSms: 3,
  /** Rappels de vaccination / vermifugation (RG‑14) : J‑7, J‑1, J0. */
  reminderDays: [7, 1, 0] as const,
  /** Vérification des rappels : toutes les heures. */
  reminderCheckEveryMin: 60,
} as const;

export type ReminderStage = (typeof NOTIFICATION_RULES.reminderDays)[number];

const DAY = 86_400_000;
/** Jour calendaire au fuseau Africa/Dakar (UTC+0, sans heure d'été). */
const dayIndex = (d: Date) => Math.floor(d.getTime() / DAY);

/** Étape de rappel du jour (7, 1 ou 0 jours avant l'échéance), ou null. */
export function reminderStage(dueAt: Date, now: Date): ReminderStage | null {
  const days = dayIndex(dueAt) - dayIndex(now);
  return (NOTIFICATION_RULES.reminderDays as readonly number[]).includes(days)
    ? (days as ReminderStage)
    : null;
}

/** Lien de carte ouvert par n'importe quel téléphone (RG‑10 : SMS avec coordonnées). */
export function mapLink(lat: number, lng: number): string {
  const f = (v: number) => v.toFixed(5);
  return `https://www.openstreetmap.org/?mlat=${f(lat)}&mlon=${f(lng)}#map=17/${f(lat)}/${f(lng)}`;
}

export interface SmsAlertInput {
  type: AlertType;
  animalName: string | null;
  details?: Record<string, unknown> | null;
  lat?: number | null;
  lng?: number | null;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fr = (v: number) => String(v).replace('.', ',');

/**
 * Texte SMS d'une alerte, en français (les versions wolof, pulaar et sérère seront fournies
 * par des locuteurs natifs : jamais de traduction automatique).
 * Phrase courte, nom de la bête en premier, lien de carte quand la position est connue.
 */
export function alertSmsText(a: SmsAlertInput): string {
  const name = a.animalName ?? 'Une bête';
  const d = a.details ?? {};
  let text: string;
  switch (a.type) {
    case 'strap_cut':
      text = `URGENT : la sangle du collier de ${name} a été coupée.`;
      break;
    case 'clasp_forced':
      text = `URGENT : le fermoir du collier de ${name} a été forcé.`;
      break;
    case 'critical_health':
      text = `URGENT : ${name} est très malade et ne bouge presque plus. Appelez le vétérinaire.`;
      break;
    case 'vet_needed':
      text = `${name} a de la fièvre et mange moins. Appelez le vétérinaire.`;
      break;
    case 'fever': {
      const t = num(d.tempC);
      text = `${name} a de la fièvre${t !== null ? ` (${fr(t)} °C)` : ''}.`;
      break;
    }
    case 'geofence_exit': {
      const km = num(d.distanceKm);
      text =
        d.forbidden === true
          ? `${name} est dans une zone interdite${typeof d.zoneName === 'string' && d.zoneName ? ` (${d.zoneName})` : ''}.`
          : `${name} est hors du pâturage${km !== null ? `, à ${fr(km)} km` : ''}.`;
      break;
    }
    case 'rumination_drop':
      text = `${name} mange moins que d'habitude.`;
      break;
    case 'low_battery':
      text = `La batterie du collier de ${name} est presque vide.`;
      break;
    case 'offline':
      text = `Le collier de ${name} ne donne plus de nouvelles.`;
      break;
    default:
      text = `Message pour ${name}.`;
  }
  if (num(a.lat) !== null && num(a.lng) !== null) text += ` Position : ${mapLink(a.lat!, a.lng!)}`;
  return `Xellou Sam — ${text}`;
}

/** Plusieurs alertes en attente pour un même éleveur : un seul SMS (docs/02 §7, regroupement). */
export function groupedSmsText(texts: readonly string[]): string {
  if (texts.length === 1) return texts[0]!;
  const strip = (s: string) => s.replace(/^Xellou Sam — /, '');
  return `Xellou Sam — ${texts.length} alertes : ${texts.map(strip).join(' | ')}`;
}

/** Rappel de soin (RG‑14) : « Vaccin PPR dans 7 jours pour Bamba, Teranga et 4 autres. » */
export function reminderSmsText(label: string, stage: ReminderStage, names: readonly string[]): string {
  const max = NOTIFICATION_RULES.maxNamesPerSms;
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  const who =
    rest > 0
      ? `${shown.join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`
      : shown.length > 1
        ? `${shown.slice(0, -1).join(', ')} et ${shown[shown.length - 1]}`
        : (shown[0] ?? '');
  const when = stage === 0 ? "aujourd'hui" : stage === 1 ? 'demain' : `dans ${stage} jours`;
  return `Xellou Sam — Rappel : ${label} ${when} pour ${who}.`;
}
