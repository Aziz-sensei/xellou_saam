import { describe, expect, it } from 'vitest';
import { ALERT_SEVERITIES, ALERT_TYPES, LANGUAGES } from '@xellou/shared';
import { AlertSeverity, AlertType, Language } from '../src/generated/prisma/enums.js';

/** La base et le code partagé doivent parler exactement le même vocabulaire. */
describe('énumérations base ↔ @xellou/shared', () => {
  it('types d’alerte', () => {
    expect(Object.values(AlertType).sort()).toEqual([...ALERT_TYPES].sort());
  });
  it('sévérités', () => {
    expect(Object.values(AlertSeverity).sort()).toEqual([...ALERT_SEVERITIES].sort());
  });
  it('langues', () => {
    expect(Object.values(Language).sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
  });
});
