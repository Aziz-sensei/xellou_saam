import { describe, expect, it } from 'vitest';
import {
  alertAllowed,
  creditDaysForAmount,
  isReduced,
  paidUntilAfterPayment,
  paymentReceivedSmsText,
  paymentReminderSmsText,
  paymentReminderStage,
  rechargeQuote,
  subscriptionStateSmsText,
  daysRemaining,
  monthlyTotalFcfa,
  subscriptionState,
  tierFor,
} from '../src/index.js';

describe('RG-15 paliers tarifaires', () => {
  it.each([
    [1, 3500],
    [3, 3500],
    [4, 2500],
    [10, 2500],
    [11, 1800],
    [25, 1800],
    [26, 1200],
    [500, 1200],
  ])('%i bêtes → %i FCFA par bête', (n, price) => {
    expect(tierFor(n).pricePerAnimalMonthFcfa).toBe(price);
  });
  it('14 bêtes = 25 200 FCFA par mois (maquette)', () => {
    expect(monthlyTotalFcfa(14)).toBe(25_200);
  });
  it('refuse 0 bête ou un nombre non entier', () => {
    expect(() => tierFor(0)).toThrow(RangeError);
    expect(() => tierFor(2.5)).toThrow(RangeError);
  });
});

describe('RG-16 crédit-jours', () => {
  it('un mois payé = 30 jours', () => {
    expect(creditDaysForAmount(25_200, 14)).toBe(30);
  });
  it('arrondit à l’inférieur', () => {
    expect(creditDaysForAmount(25_199, 14)).toBe(29);
    expect(creditDaysForAmount(0, 14)).toBe(0);
  });
});

describe('RG-17 impayés', () => {
  it.each([
    [-3, 'active'],
    [0, 'active'],
    [1, 'overdue'],
    [4, 'overdue'],
    [5, 'degraded'],
    [9, 'degraded'],
    [10, 'suspended'],
  ])('J+%i → %s', (d, state) => {
    expect(subscriptionState(d)).toBe(state);
  });
  it('compte les jours restants en jours calendaires (UTC = Dakar)', () => {
    expect(daysRemaining(new Date('2026-12-23T00:00:00Z'), new Date('2026-12-05T23:59:00Z'))).toBe(
      18,
    );
    expect(daysRemaining(new Date('2026-12-01T00:00:00Z'), new Date('2026-12-06T08:00:00Z'))).toBe(
      -5,
    );
  });
});

describe('Lot 8 : décisions R‑11, R‑12, R‑14', () => {
  const D = (s: string) => new Date(`${s}T00:00:00Z`);
  it('R‑14 : en mode réduit, seules les alertes critiques et la position restent', () => {
    expect(alertAllowed('strap_cut', 'degraded')).toBe(true);
    expect(alertAllowed('critical_health', 'degraded')).toBe(true);
    expect(alertAllowed('geofence_exit', 'suspended')).toBe(true);
    expect(alertAllowed('fever', 'degraded')).toBe(false);
    expect(alertAllowed('rumination_drop', 'degraded')).toBe(false);
    expect(alertAllowed('fever', 'overdue')).toBe(true);
    expect(alertAllowed('fever', null)).toBe(true);
    expect(isReduced('degraded')).toBe(true);
    expect(isReduced('overdue')).toBe(false);
  });
  it('R‑12 : rappels J‑5, J‑2, J0, J+3', () => {
    const due = D('2026-12-23');
    const stage = (d: string) => paymentReminderStage(due, new Date(`${d}T09:00:00Z`));
    expect(stage('2026-12-18')).toBe(5);
    expect(stage('2026-12-19')).toBeNull();
    expect(stage('2026-12-21')).toBe(2);
    expect(stage('2026-12-23')).toBe(0);
    expect(stage('2026-12-26')).toBe(-3);
    expect(stage('2026-12-27')).toBeNull();
  });
  it('R‑11 : un paiement en avance ou pendant la grâce prolonge l’échéance', () => {
    expect(paidUntilAfterPayment(D('2026-12-23'), 30, D('2026-12-07'))).toEqual(D('2027-01-22'));
    expect(paidUntilAfterPayment(D('2026-12-01'), 30, D('2026-12-07'))).toEqual(D('2026-12-31'));
  });
  it('R‑11 : ligne suspendue ou premier paiement → on repart d’aujourd’hui', () => {
    expect(paidUntilAfterPayment(D('2026-11-20'), 30, new Date('2026-12-07T15:00:00Z'))).toEqual(D('2027-01-06'));
    expect(paidUntilAfterPayment(null, 30, new Date('2026-12-07T15:00:00Z'))).toEqual(D('2027-01-06'));
  });
  it('recharge d’un mois au palier unique (R‑24)', () => {
    expect(rechargeQuote(14)).toEqual({ amountFcfa: 25_200, days: 30 });
    expect(rechargeQuote(12)).toEqual({ amountFcfa: 21_600, days: 30 });
    expect(rechargeQuote(0)).toBeNull();
  });
  it('SMS de rappel et de paiement', () => {
    expect(paymentReminderSmsText(5, 25_200, D('2026-12-23'), 'https://x.sn/p')).toBe(
      'Xellou Sam : votre abonnement se termine dans 5 jours (23/12/2026). Rechargez 25 200 FCFA avec Wave ou Orange Money : https://x.sn/p',
    );
    expect(paymentReminderSmsText(-3, 25_200, D('2026-12-23'), 'L')).toContain('s’arrêtera dans 2 jours');
    expect(paymentReceivedSmsText(25_200, 30, D('2027-01-22'))).toContain('Payé jusqu’au 22/01/2027');
    expect(subscriptionStateSmsText('degraded', 'L')).toContain('alertes graves et la position restent actives');
  });
});
