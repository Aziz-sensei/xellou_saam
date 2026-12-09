import type { TFunction } from 'i18next';
import { formatFcfa, type SubscriptionState } from '@xellou/shared';

export type Provider = 'wave' | 'orange_money';
export type PaymentStatus = 'pending' | 'confirmed' | 'failed' | 'refunded';

export interface Payment {
  id: string;
  provider: Provider;
  amountFcfa: number;
  days: number | null;
  status: PaymentStatus;
  reference: string | null;
  failureReason: string | null;
  createdAt: string;
  confirmedAt: string | null;
  refundedAt: string | null;
  /** Frais de transfert de propriété (RG‑13) plutôt qu'un mois d'abonnement. */
  transferId?: string | null;
}

export interface BillingSummary {
  farmId: string;
  state: SubscriptionState | null;
  paidUntil: string | null;
  daysLeft: number | null;
  reduced: boolean;
  equippedAnimals: number;
  pricePerAnimalFcfa: number | null;
  quote: { amountFcfa: number; days: number } | null;
  sandbox: boolean;
  pending: Payment | null;
  payments: Payment[];
}

export interface SubscriptionRow {
  farmId: string;
  farmName: string;
  region: string;
  owner: { id: string; fullName: string; phone: string | null };
  equippedAnimals: number;
  pricePerAnimalFcfa: number | null;
  monthlyFcfa: number;
  state: SubscriptionState | null;
  paidUntil: string | null;
  daysLeft: number | null;
}

export interface SubscriptionList {
  items: SubscriptionRow[];
  counts: Record<SubscriptionState | 'none', number>;
  mrrFcfa: number;
  collectedThisMonthFcfa: number;
}

export interface AdminPayment extends Payment {
  farmName: string | null;
  ownerName: string | null;
}

export const providerName = (p: Provider) => (p === 'wave' ? 'Wave' : 'Orange Money');

/** Couleur KISS de l'état (toujours accompagnée d'une icône et d'un mot). */
export function stateTone(state: SubscriptionState | null): 'ok' | 'info' | 'watch' | 'alert' | 'off' {
  if (state === 'active') return 'ok';
  if (state === 'overdue') return 'watch';
  if (state === 'degraded') return 'watch';
  if (state === 'suspended') return 'alert';
  return 'off';
}

/** Date longue « 23 décembre » (heure de Dakar). */
export const longDate = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(iso));

/** Phrase principale de l'écran Payer et du bandeau de l'accueil. */
export function planHeadline(t: TFunction, s: { state: SubscriptionState | null; daysLeft: number | null }) {
  if (s.state === null || s.daysLeft === null) return t('pay.none');
  if (s.state === 'suspended') return t('pay.suspended');
  if (s.state === 'degraded') return t('pay.degraded');
  if (s.daysLeft < 0) return t('pay.late', { count: -s.daysLeft });
  if (s.daysLeft === 0) return t('pay.endsToday');
  return t('pay.paidFor', { count: s.daysLeft });
}

export const fcfaSpoken = (n: number) => formatFcfa(n).replace(/\u00a0/g, ' ');
