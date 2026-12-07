/**
 * Abonnement prépayé « crédit-jours » — CDC §8, §9B, §9D (RG-16, RG-17, RG-18).
 * Décisions du 07/12/2026 sur les contradictions du CDC (docs/03, docs/06 « Ajouts du lot 8 ») :
 *  - R‑11 : crédit‑jours prépayé + délais de grâce : J0 = crédit épuisé, J+5 mode réduit, J+10 ligne suspendue ;
 *  - R‑12 : rappels J‑5, J‑2, J0, J+3 ;
 *  - R‑14 : en mode réduit, les alertes critiques (sabotage, vol, santé grave) et la position restent actives ;
 *  - R‑24 : palier unique appliqué à toutes les bêtes.
 */
import type { AlertType } from '../domain/status.js';
import { formatDate, formatFcfa } from '../format.js';
import { monthlyTotalFcfa } from './pricing.js';

export const BILLING_RULES = {
  /** Mode réduit : courbes, rumination, fièvre et rappels de soins en pause ; alertes critiques et GPS conservés. */
  degradedAfterDaysPastDue: 5,
  /** Suspension de la ligne du collier. */
  suspendedAfterDaysPastDue: 10,
  /** Réactivation complète visée après paiement (secondes). */
  reactivationTargetSeconds: 30,
  daysPerMonth: 30,
  /** Rappels de paiement, en jours restants avant l'échéance (négatif = après) : J‑5, J‑2, J0, J+3 (R‑12). */
  reminderDaysLeft: [5, 2, 0, -3],
  /** Une recharge = 1 mois (maquette B8 « Ajouter 1 mois »). */
  rechargeMonths: 1,
} as const;

export type SubscriptionState = 'active' | 'overdue' | 'degraded' | 'suspended';

const DAY_MS = 86_400_000;

/** Jours entiers restants avant l'échéance (négatif = jours de retard). Fuseau Africa/Dakar = UTC. */
export function daysRemaining(paidUntil: Date, now: Date): number {
  const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.round((utcDay(paidUntil) - utcDay(now)) / DAY_MS);
}

/** Délais d'impayés réglables (A10) ; par défaut ceux du cahier des charges. */
export interface BillingDelays {
  degradedAfterDaysPastDue: number;
  suspendedAfterDaysPastDue: number;
}

export function subscriptionState(daysPastDue: number, delays: BillingDelays = BILLING_RULES): SubscriptionState {
  if (daysPastDue >= delays.suspendedAfterDaysPastDue) return 'suspended';
  if (daysPastDue >= delays.degradedAfterDaysPastDue) return 'degraded';
  if (daysPastDue > 0) return 'overdue';
  return 'active';
}

/**
 * Jours de service achetés par un paiement (déduit de RG-15 + RG-16 : mois de 30 jours,
 * arrondi à l'inférieur pour ne jamais offrir de jours non payés).
 */
export function creditDaysForAmount(amountFcfa: number, animalCount: number): number {
  if (amountFcfa <= 0) return 0;
  const perDay = monthlyTotalFcfa(animalCount) / BILLING_RULES.daysPerMonth;
  return Math.floor(amountFcfa / perDay + 1e-9);
}

/**
 * Alertes conservées en mode réduit et pendant la suspension (R‑14) : sabotage, vol (sortie de zone),
 * santé grave, et l'état du collier (muet, batterie) qui protège contre le vol.
 * Coupées : fièvre, « vétérinaire nécessaire », rumination, rappels de soins.
 */
export const REDUCED_MODE_ALERTS: readonly AlertType[] = [
  'strap_cut',
  'clasp_forced',
  'critical_health',
  'geofence_exit',
  'offline',
  'low_battery',
];

/** Une alerte de ce type peut‑elle être levée pour une ferme dans cet état d'abonnement ? */
export function alertAllowed(type: AlertType, state: SubscriptionState | null): boolean {
  if (state !== 'degraded' && state !== 'suspended') return true;
  return REDUCED_MODE_ALERTS.includes(type);
}

/** Les services « confort » (courbes, rappels de soins) sont‑ils en pause ? */
export const isReduced = (state: SubscriptionState | null) => state === 'degraded' || state === 'suspended';

const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Nouvelle échéance après l'achat de `days` jours.
 * Tant que la ligne n'est pas suspendue, les jours de grâce ont été servis : on repart de l'ancienne échéance.
 * Ligne suspendue (ou premier paiement) : on repart d'aujourd'hui (rien n'a été servi).
 */
export function paidUntilAfterPayment(
  paidUntil: Date | null,
  days: number,
  now: Date,
  suspendedAfterDaysPastDue: number = BILLING_RULES.suspendedAfterDaysPastDue,
): Date {
  const today = startOfDay(now);
  let base = today;
  if (paidUntil) {
    const late = -daysRemaining(paidUntil, now);
    base = late >= suspendedAfterDaysPastDue ? today : startOfDay(paidUntil);
  }
  return new Date(base.getTime() + days * DAY_MS);
}

/** Étape de rappel du jour (5, 2, 0 ou −3 jours restants), sinon null. */
export function paymentReminderStage(
  paidUntil: Date,
  now: Date,
  reminderDaysLeft: readonly number[] = BILLING_RULES.reminderDaysLeft,
): number | null {
  const left = daysRemaining(paidUntil, now);
  return reminderDaysLeft.includes(left) ? left : null;
}

/** Prix d'une recharge d'un mois pour le cheptel équipé (null : aucune bête équipée). */
export function rechargeQuote(equippedAnimals: number) {
  if (equippedAnimals < 1) return null;
  const amountFcfa = monthlyTotalFcfa(equippedAnimals) * BILLING_RULES.rechargeMonths;
  return { amountFcfa, days: BILLING_RULES.daysPerMonth * BILLING_RULES.rechargeMonths };
}

// ───────────── SMS (français en attendant les textes des locuteurs natifs) ─────────────

export function paymentReminderSmsText(
  daysLeft: number,
  amountFcfa: number,
  paidUntil: Date,
  link: string,
  degradedAfterDaysPastDue: number = BILLING_RULES.degradedAfterDaysPastDue,
): string {
  const head =
    daysLeft > 0
      ? `Xellou Sam : votre abonnement se termine dans ${daysLeft} jours (${formatDate(paidUntil)}).`
      : daysLeft === 0
        ? 'Xellou Sam : votre abonnement se termine aujourd’hui.'
        : `Xellou Sam : votre abonnement est terminé depuis ${-daysLeft} jours. Le suivi santé s’arrêtera dans ${Math.max(0, degradedAfterDaysPastDue + daysLeft)} jours.`;
  return `${head} Rechargez ${formatFcfa(amountFcfa)} avec Wave ou Orange Money : ${link}`;
}

export function paymentReceivedSmsText(amountFcfa: number, days: number, paidUntil: Date): string {
  return `Xellou Sam : paiement reçu, ${formatFcfa(amountFcfa)}. +${days} jours. Payé jusqu’au ${formatDate(paidUntil)}. Merci !`;
}

export function subscriptionStateSmsText(
  state: 'degraded' | 'suspended',
  link: string,
  suspendedAfterDaysPastDue: number = BILLING_RULES.suspendedAfterDaysPastDue,
): string {
  return state === 'degraded'
    ? `Xellou Sam : abonnement non payé. Le suivi santé est en pause ; les alertes graves et la position restent actives. Rechargez : ${link}`
    : `Xellou Sam : abonnement non payé depuis ${suspendedAfterDaysPastDue} jours. La ligne des colliers est coupée. Rechargez pour tout relancer : ${link}`;
}
