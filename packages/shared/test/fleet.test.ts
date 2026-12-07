import { describe, expect, it } from 'vitest';
import { deviceIssues, signalLevel, telemetryProblems } from '../src/index.js';

const now = new Date('2026-12-06T12:00:00Z');
const ago = (min: number) => new Date(now.getTime() - min * 60_000);

describe('validation des mesures', () => {
  it('accepte une mesure plausible', () => {
    expect(
      telemetryProblems(
        { ts: ago(1), lat: 14.77, lng: -17.11, tempC: 38.9, activity: 40, batteryPct: 80, rssi: -95 },
        now,
      ),
    ).toEqual([]);
  });
  it('rejette les valeurs physiquement impossibles', () => {
    expect(telemetryProblems({ ts: ago(1), tempC: 29.9 }, now)).toContain('température impossible');
    expect(telemetryProblems({ ts: ago(1), tempC: 45.1 }, now)).toContain('température impossible');
    expect(telemetryProblems({ ts: ago(1), batteryPct: 101 }, now)).toContain('batterie impossible');
    expect(telemetryProblems({ ts: ago(1), activity: Number.NaN }, now)).toContain(
      'activité impossible',
    );
  });
  it('rejette les positions aberrantes ou incomplètes', () => {
    expect(telemetryProblems({ ts: ago(1), lat: 0, lng: 0 }, now)).toContain('position nulle (0, 0)');
    expect(telemetryProblems({ ts: ago(1), lat: 95, lng: 1 }, now)).toContain('position impossible');
    expect(telemetryProblems({ ts: ago(1), lat: 14 }, now)).toContain('position incomplète');
  });
  it('rejette les dates du futur ou trop anciennes', () => {
    expect(telemetryProblems({ ts: ago(-10) }, now)).toContain('ts dans le futur');
    expect(telemetryProblems({ ts: ago(-4) }, now)).toEqual([]);
    expect(telemetryProblems({ ts: ago(8 * 24 * 60) }, now)).toContain('ts trop ancien');
  });
});

describe('état des colliers', () => {
  const base = {
    state: 'active' as const,
    lastSeenAt: ago(10),
    batteryPct: 80,
    strapOk: true,
    claspState: 'locked' as const,
    simActive: true,
  };
  it('aucun problème pour un collier sain', () => {
    expect(deviceIssues(base, now)).toEqual([]);
  });
  it('liste les problèmes, les plus graves d’abord', () => {
    expect(
      deviceIssues(
        { ...base, strapOk: false, claspState: 'forced', lastSeenAt: ago(180), batteryPct: 14 },
        now,
      ),
    ).toEqual(['strap_cut', 'clasp_forced', 'offline', 'low_battery']);
    expect(deviceIssues({ ...base, lastSeenAt: null, simActive: false }, now)).toEqual([
      'never_seen',
      'sim_suspended',
    ]);
  });
  it('un collier en stock n’a pas de problème de service', () => {
    expect(deviceIssues({ ...base, state: 'stock', lastSeenAt: null }, now)).toEqual([]);
  });
  it('qualité du signal', () => {
    expect(signalLevel(-80)).toBe('good');
    expect(signalLevel(-100)).toBe('fair');
    expect(signalLevel(-120)).toBe('poor');
    expect(signalLevel(null)).toBe('none');
  });
});
