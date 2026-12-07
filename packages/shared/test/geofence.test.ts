import { describe, expect, it } from 'vitest';
import {
  circleRing,
  distanceToPolygonEdgeM,
  GEOFENCE_RULES,
  isInsidePolygon,
  placeOf,
  ringCenter,
  transformRing,
  type ZoneGeometry,
} from '../src/index.js';

const C = { lat: 14.7756, lng: -17.1102 };
/** Décale un point de dx mètres vers l'est et dy vers le nord. */
const at = (dx: number, dy: number) => ({
  lat: C.lat + dy / 110_574,
  lng: C.lng + dx / (111_320 * Math.cos((C.lat * Math.PI) / 180)),
});
// Carré de 400 m de côté centré sur C.
const square = [at(-200, -200), at(200, -200), at(200, 200), at(-200, 200)];
const pasture: ZoneGeometry = { kind: 'allowed', shape: 'polygon', ring: square, name: 'Pâturage' };
const circle: ZoneGeometry = { kind: 'allowed', shape: 'circle', center: C, radiusM: 400 };

describe('polygones', () => {
  it('dedans / dehors', () => {
    expect(isInsidePolygon(C, square)).toBe(true);
    expect(isInsidePolygon(at(250, 0), square)).toBe(false);
  });
  it('distance au bord', () => {
    expect(distanceToPolygonEdgeM(at(150, 0), square)).toBeCloseTo(50, 0);
    expect(distanceToPolygonEdgeM(at(300, 0), square)).toBeCloseTo(100, 0);
  });
});

describe('où est la bête ? (RG-09, RG-10)', () => {
  it('dans le pâturage', () => {
    expect(placeOf(C, [pasture]).kind).toBe('inside');
  });
  it('près de la limite : bande d’avertissement', () => {
    const p = placeOf(at(200 - GEOFENCE_RULES.warningBandM / 2, 0), [pasture]);
    expect(p.kind).toBe('near');
  });
  it('hors du pâturage, avec la distance', () => {
    const p = placeOf(at(1000, 0), [pasture]);
    expect(p).toMatchObject({ kind: 'outside', zoneName: 'Pâturage' });
    expect(p.distanceM).toBeGreaterThan(790);
    expect(p.distanceM).toBeLessThan(810);
  });
  it('cercle : dedans et dehors', () => {
    expect(placeOf(at(100, 100), [circle]).kind).toBe('inside');
    const out = placeOf(at(500, 0), [circle]);
    expect(out.kind).toBe('outside');
    expect(Math.abs(out.distanceM! - 100)).toBeLessThanOrEqual(2);
  });
  it('zone interdite prioritaire, même dans le pâturage', () => {
    const forbidden: ZoneGeometry = { kind: 'forbidden', shape: 'circle', center: C, radiusM: 50, name: 'Puits' };
    expect(placeOf(C, [pasture, forbidden])).toMatchObject({ kind: 'forbidden', zoneName: 'Puits' });
  });
  it('plusieurs pâturages : dedans si dans l’un d’eux ; zones inactives ignorées', () => {
    const far: ZoneGeometry = { kind: 'allowed', shape: 'circle', center: at(2000, 0), radiusM: 300 };
    expect(placeOf(at(2000, 0), [pasture, far]).kind).toBe('inside');
    expect(placeOf(at(2000, 0), [pasture, { ...far, active: false }]).kind).toBe('outside');
  });
  it('aucun pâturage dessiné', () => {
    expect(placeOf(C, []).kind).toBe('nozone');
  });
});

describe('modifications permises à l’éleveur', () => {
  it('agrandir garde le centre ; déplacer garde la forme', () => {
    const big = transformRing(square, 2);
    expect(ringCenter(big).lat).toBeCloseTo(C.lat, 9);
    expect(placeOf(at(350, 0), [{ ...pasture, ring: big }]).kind).toBe('inside');
    const moved = transformRing(square, 1, at(1000, 0));
    expect(placeOf(at(1000, 0), [{ ...pasture, ring: moved }]).kind).toBe('inside');
    expect(placeOf(C, [{ ...pasture, ring: moved }]).kind).toBe('outside');
  });
  it('un cercle dessiné en polygone reste à la bonne taille', () => {
    const ring = circleRing(C, 200);
    expect(distanceToPolygonEdgeM(C, ring)).toBeGreaterThan(198);
    expect(distanceToPolygonEdgeM(C, ring)).toBeLessThan(201);
  });
});
