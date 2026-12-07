import { describe, expect, it } from 'vitest';
import {
  BILLING_RULES,
  DEFAULT_SETTINGS,
  currentFeverDurationMin,
  deviceIssues,
  evaluateHealth,
  paymentReminderStage,
  settingsErrors,
  sortReminderDays,
  subscriptionState,
} from '../src/index.js';

describe('Paramètres réglables (A10)', () => {
  it('valeurs par défaut = cahier des charges', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      feverTempC: 39.5,
      ruminationDropPct: 30,
      lowBatteryPct: 15,
      degradedAfterDaysPastDue: 5,
      suspendedAfterDaysPastDue: 10,
      reminderDaysLeft: [5, 2, 0, -3],
    });
    expect(settingsErrors(DEFAULT_SETTINGS)).toEqual([]);
  });
  it('refuse les valeurs hors bornes et les incohérences', () => {
    const errs = settingsErrors({
      ...DEFAULT_SETTINGS,
      feverTempC: 45,
      suspendedAfterDaysPastDue: 5,
      reminderDaysLeft: [2, 2],
    });
    expect(errs.map((e) => e.field).sort()).toEqual(['feverTempC', 'reminderDaysLeft', 'suspendedAfterDaysPastDue']);
    expect(settingsErrors({ ...DEFAULT_SETTINGS, reminderDaysLeft: [] })[0]!.field).toBe('reminderDaysLeft');
  });
  it('trie les rappels du plus tôt au plus tard', () => {
    expect(sortReminderDays([0, -3, 5, 2])).toEqual([5, 2, 0, -3]);
  });
  it('les règles utilisent les seuils réglés', () => {
    const t0 = Date.UTC(2026, 11, 7, 8);
    const s = [0, 10, 20, 30, 40].map((m) => ({ ts: t0 + m * 60_000, tempC: 39.2 }));
    expect(currentFeverDurationMin(s)).toBe(0);
    expect(currentFeverDurationMin(s, 15, 39)).toBe(40);
    expect(evaluateHealth({ fever: false, ruminationDropPct: 25, immobile: false })).toBeNull();
    expect(evaluateHealth({ fever: false, ruminationDropPct: 25, immobile: false }, 20)).toBe('rumination_drop');
    const d = { state: 'active' as const, lastSeenAt: new Date(t0), batteryPct: 18, strapOk: true, claspState: 'locked' as const, simActive: true };
    expect(deviceIssues(d, new Date(t0))).toEqual([]);
    expect(deviceIssues(d, new Date(t0), 20)).toEqual(['low_battery']);
    expect(subscriptionState(4, { degradedAfterDaysPastDue: 3, suspendedAfterDaysPastDue: 8 })).toBe('degraded');
    expect(subscriptionState(4, BILLING_RULES)).toBe('overdue');
    const due = new Date('2026-12-23T00:00:00Z');
    expect(paymentReminderStage(due, new Date('2026-12-16T09:00:00Z'), [7, 1])).toBe(7);
  });
});
