/**
 * Abonnement prépayé « crédit-jours » — CDC §8, §9B, §9D (RG-16, RG-17, RG-18).
 * Seules les étapes cohérentes dans tout le CDC sont codées : J+5 mode réduit, J+10 suspension.
 * Le calendrier des rappels avant échéance est contradictoire dans le CDC (docs/03 R-12) :
 * il sera paramétrable et n'est pas figé ici.
 */
import { monthlyTotalFcfa } from './pricing.js';

export const BILLING_RULES = {
  /** Mode réduit : santé et rumination en pause, GPS conservé. */
  degradedAfterDaysPastDue: 5,
  /** Suspension de la ligne du collier. */
  suspendedAfterDaysPastDue: 10,
  /** Réactivation complète visée après paiement (secondes). */
  reactivationTargetSeconds: 30,
  daysPerMonth: 30,
} as const;

export type SubscriptionState = 'active' | 'overdue' | 'degraded' | 'suspended';

const DAY_MS = 86_400_000;

/** Jours entiers restants avant l'échéance (négatif = jours de retard). Fuseau Africa/Dakar = UTC. */
export function daysRemaining(paidUntil: Date, now: Date): number {
  const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.round((utcDay(paidUntil) - utcDay(now)) / DAY_MS);
}

export function subscriptionState(daysPastDue: number): SubscriptionState {
  if (daysPastDue >= BILLING_RULES.suspendedAfterDaysPastDue) return 'suspended';
  if (daysPastDue >= BILLING_RULES.degradedAfterDaysPastDue) return 'degraded';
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
