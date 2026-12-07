import { describe, expect, it } from 'vitest';
import {
  alertSmsText,
  canTransition,
  escalatedSeverity,
  groupedSmsText,
  mapLink,
  reminderSmsText,
  reminderStage,
} from '../src/index.js';

describe('workflow des alertes', () => {
  it('nouvelle → en cours → résolue / fausse alerte', () => {
    expect(canTransition('new', 'in_progress')).toBe(true);
    expect(canTransition('new', 'resolved')).toBe(true);
    expect(canTransition('in_progress', 'false_alarm')).toBe(true);
    expect(canTransition('in_progress', 'new')).toBe(false);
  });
  it('une alerte close peut être rouverte, pas reclose', () => {
    expect(canTransition('resolved', 'in_progress')).toBe(true);
    expect(canTransition('resolved', 'false_alarm')).toBe(false);
    expect(canTransition('false_alarm', 'resolved')).toBe(false);
  });
  it('escalader monte d’un cran, critique reste critique', () => {
    expect(escalatedSeverity('info')).toBe('medium');
    expect(escalatedSeverity('medium')).toBe('high');
    expect(escalatedSeverity('high')).toBe('critical');
    expect(escalatedSeverity('critical')).toBe('critical');
  });
});

describe('rappels de soins (RG‑14)', () => {
  const now = new Date('2026-12-07T09:30:00Z');
  it('J‑7, J‑1 et J0 au jour calendaire', () => {
    expect(reminderStage(new Date('2026-12-14T18:00:00Z'), now)).toBe(7);
    expect(reminderStage(new Date('2026-12-08T00:00:00Z'), now)).toBe(1);
    expect(reminderStage(new Date('2026-12-07T23:59:00Z'), now)).toBe(0);
  });
  it('rien les autres jours, ni après l’échéance', () => {
    expect(reminderStage(new Date('2026-12-10T10:00:00Z'), now)).toBeNull();
    expect(reminderStage(new Date('2026-12-06T10:00:00Z'), now)).toBeNull();
  });
  it('SMS de rappel court, au plus 3 noms', () => {
    expect(reminderSmsText('Vaccin PPR', 7, ['Bamba'])).toBe(
      'Xellou Sam — Rappel : Vaccin PPR dans 7 jours pour Bamba.',
    );
    expect(reminderSmsText('Vaccin PPR', 1, ['Bamba', 'Awa'])).toContain('demain pour Bamba et Awa');
    expect(reminderSmsText('Vermifuge', 0, ['A', 'B', 'C', 'D', 'E'])).toContain(
      "aujourd'hui pour A, B, C et 2 autres",
    );
  });
});

describe('SMS des alertes', () => {
  it('sortie de zone : distance et lien de carte (RG‑10)', () => {
    const s = alertSmsText({
      type: 'geofence_exit',
      animalName: 'Bamba',
      details: { distanceKm: 1.4 },
      lat: 14.79,
      lng: -16.92,
    });
    expect(s).toContain('Bamba est hors du pâturage, à 1,4 km');
    expect(s).toContain(mapLink(14.79, -16.92));
  });
  it('sabotage : urgent, sans position si inconnue', () => {
    const s = alertSmsText({ type: 'strap_cut', animalName: 'Teranga' });
    expect(s).toBe('Xellou Sam — URGENT : la sangle du collier de Teranga a été coupée.');
  });
  it('zone interdite nommée', () => {
    expect(
      alertSmsText({ type: 'geofence_exit', animalName: 'Awa', details: { forbidden: true, zoneName: 'Champ' } }),
    ).toContain('Awa est dans une zone interdite (Champ)');
  });
  it('plusieurs alertes : un seul SMS', () => {
    const a = alertSmsText({ type: 'fever', animalName: 'A', details: { tempC: 40.1 } });
    const b = alertSmsText({ type: 'fever', animalName: 'B' });
    expect(groupedSmsText([a])).toBe(a);
    expect(groupedSmsText([a, b])).toBe('Xellou Sam — 2 alertes : A a de la fièvre (40,1 °C). | B a de la fièvre.');
  });
  it('lien de carte à 5 décimales', () => {
    expect(mapLink(14.7912345, -16.9)).toBe(
      'https://www.openstreetmap.org/?mlat=14.79123&mlon=-16.90000#map=17/14.79123/-16.90000',
    );
  });
});
