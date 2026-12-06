import { describe, expect, it } from 'vitest';
import {
  creditDaysForAmount,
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
