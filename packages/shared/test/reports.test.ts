import { describe, expect, it } from 'vitest';
import { bucketIndex, can, median, reportBuckets, reportStart, toCsv } from '../src/index.js';

const now = new Date('2026-12-07T15:30:00Z');

describe('rapports : tranches de temps', () => {
  it('30 jours : 30 jours pleins, aujourd’hui compris', () => {
    const b = reportBuckets('30d', now);
    expect(b).toHaveLength(30);
    expect(b[0]!.key).toBe('2026-11-08');
    expect(b.at(-1)!.key).toBe('2026-12-07');
    expect(bucketIndex(b, now)).toBe(29);
  });

  it('3 mois : 13 semaines contiguës', () => {
    const b = reportBuckets('3m', now);
    expect(b).toHaveLength(13);
    for (let i = 1; i < b.length; i++) expect(b[i]!.start.getTime()).toBe(b[i - 1]!.end.getTime());
    expect(bucketIndex(b, now)).toBe(12);
  });

  it('12 mois : du 1er janvier au mois courant', () => {
    const b = reportBuckets('12m', now);
    expect(b.map((x) => x.key)).toEqual([
      '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
    ]);
    expect(reportStart('12m', now).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(bucketIndex(b, new Date('2025-12-31T23:59:59Z'))).toBe(-1);
  });

  it('médiane', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('rapports : CSV', () => {
  it('BOM, point‑virgule, guillemets, virgule décimale, formules neutralisées', () => {
    const csv = toCsv(['Nom', 'Montant', 'Note'], [
      ['Ferme ; Diop', 1500.5, 'dit "bon"'],
      ['=SOMME(A1)', null, new Date('2026-12-07T00:00:00Z')],
    ]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Nom;Montant;Note',
      '"Ferme ; Diop";1500,5;"dit ""bon"""',
      "'=SOMME(A1);;2026-12-07T00:00:00.000Z",
      '',
    ]);
  });
});

describe('permissions', () => {
  it('la finance voit les rapports financiers mais ne règle pas les seuils', () => {
    expect(can('finance', 'reports.finance')).toBe(true);
    expect(can('finance', 'settings.write')).toBe(false);
    expect(can('iot_technician', 'reports.finance')).toBe(false);
    expect(can('super_admin', 'team.manage')).toBe(true);
  });
});
