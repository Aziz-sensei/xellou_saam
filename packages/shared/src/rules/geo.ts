/** Distances — utilisées pour la recherche de vétérinaires (RG-19) et les pâturages (RG-09). */
export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Distance à vol d'oiseau (formule de Haversine), en km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Pâturage circulaire (RG-09) : le point est-il dans le cercle ? */
export function isInsideCircle(point: LatLng, center: LatLng, radiusM: number): boolean {
  return haversineKm(point, center) * 1000 <= radiusM;
}

// ───────────── Pâturages et zones (M6, RG-09, RG-10) ─────────────

export const ZONE_KINDS = ['allowed', 'forbidden'] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];
export const ZONE_SHAPES = ['circle', 'polygon'] as const;
export type ZoneShape = (typeof ZONE_SHAPES)[number];

export const GEOFENCE_RULES = {
  /**
   * Bande d'avertissement à l'intérieur du pâturage : la bête « approche de la limite » (RG-10, voix).
   * Valeur proposée : le CDC ne la chiffre pas (R-16).
   */
  warningBandM: 30,
  /** Anti-oscillation (proposé) : alerte de sortie après 2 positions consécutives hors zone. */
  exitConfirmPositions: 2,
  /** Rayons proposés à la création d'un pâturage circulaire (RG-09 : 50 m, 200 m, 1 km…). */
  presetRadiiM: [50, 200, 500, 1000],
  minRadiusM: 20,
  maxRadiusM: 20_000,
  /** Polygone : 3 à 100 sommets. */
  maxVertices: 100,
  /** Durée du trajet affiché sur la carte (h). */
  trackHours: 24,
} as const;

export interface ZoneGeometry {
  kind: ZoneKind;
  shape: ZoneShape;
  /** Cercle : centre et rayon. */
  center?: LatLng | null;
  radiusM?: number | null;
  /** Polygone : sommets (sans répéter le premier). */
  ring?: LatLng[] | null;
  name?: string;
  active?: boolean;
}

/** Projection locale en mètres autour d'une origine (suffisante à l'échelle d'une ferme). */
function toXY(origin: LatLng, p: LatLng) {
  const kx = 111_320 * Math.cos(rad(origin.lat));
  return { x: (p.lng - origin.lng) * kx, y: (p.lat - origin.lat) * 110_574 };
}

/** Le point est-il dans le polygone ? (algorithme du rayon) */
export function isInsidePolygon(p: LatLng, ring: readonly LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.lat > p.lat !== b.lat > p.lat) {
      const lngAt = ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng;
      if (p.lng < lngAt) inside = !inside;
    }
  }
  return inside;
}

/** Distance (m) du point au bord du polygone. */
export function distanceToPolygonEdgeM(p: LatLng, ring: readonly LatLng[]): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = toXY(p, ring[j]!);
    const b = toXY(p, ring[i]!);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}

/** Position du point par rapport à une zone : dedans ou non, et distance au bord (m). */
export function zoneEdge(p: LatLng, z: ZoneGeometry): { inside: boolean; edgeM: number } | null {
  if (z.shape === 'circle' && z.center && z.radiusM) {
    const d = haversineKm(p, z.center) * 1000;
    return { inside: d <= z.radiusM, edgeM: Math.abs(z.radiusM - d) };
  }
  if (z.shape === 'polygon' && z.ring && z.ring.length >= 3) {
    return { inside: isInsidePolygon(p, z.ring), edgeM: distanceToPolygonEdgeM(p, z.ring) };
  }
  return null;
}

/**
 * Où est la bête ? (« le lieu en mots », docs/05)
 * - forbidden : dans une zone interdite ;
 * - outside : hors de tous les pâturages (distance au plus proche) ;
 * - near : dans un pâturage mais près de la limite (bande d'avertissement) ;
 * - inside : dans le pâturage ;
 * - nozone : aucun pâturage dessiné.
 */
export type PlaceKind = 'inside' | 'near' | 'outside' | 'forbidden' | 'nozone';
export interface Place {
  kind: PlaceKind;
  /** Distance au pâturage le plus proche (sortie) ou au bord (avertissement), en mètres. */
  distanceM: number | null;
  zoneName: string | null;
}

export function placeOf(p: LatLng, zones: readonly ZoneGeometry[]): Place {
  const active = zones.filter((z) => z.active !== false);
  for (const z of active.filter((x) => x.kind === 'forbidden')) {
    if (zoneEdge(p, z)?.inside) return { kind: 'forbidden', distanceM: null, zoneName: z.name ?? null };
  }
  const allowed = active.filter((z) => z.kind === 'allowed');
  if (!allowed.length) return { kind: 'nozone', distanceM: null, zoneName: null };
  let nearest: { d: number; name: string | null } | null = null;
  let best: { edge: number; name: string | null } | null = null;
  for (const z of allowed) {
    const e = zoneEdge(p, z);
    if (!e) continue;
    if (e.inside) {
      if (!best || e.edgeM > best.edge) best = { edge: e.edgeM, name: z.name ?? null };
    } else if (!nearest || e.edgeM < nearest.d) nearest = { d: e.edgeM, name: z.name ?? null };
  }
  if (best) {
    return best.edge < GEOFENCE_RULES.warningBandM
      ? { kind: 'near', distanceM: Math.round(best.edge), zoneName: best.name }
      : { kind: 'inside', distanceM: null, zoneName: best.name };
  }
  if (!nearest) return { kind: 'nozone', distanceM: null, zoneName: null };
  return { kind: 'outside', distanceM: Math.round(nearest.d), zoneName: nearest.name };
}

/** Centre (moyenne des sommets) d'un polygone. */
export function ringCenter(ring: readonly LatLng[]): LatLng {
  const n = ring.length || 1;
  return {
    lat: ring.reduce((s, p) => s + p.lat, 0) / n,
    lng: ring.reduce((s, p) => s + p.lng, 0) / n,
  };
}

/** Agrandir (factor > 1) et déplacer un polygone : seules modifications permises à l'éleveur. */
export function transformRing(ring: readonly LatLng[], factor: number, newCenter?: LatLng): LatLng[] {
  const c = ringCenter(ring);
  const to = newCenter ?? c;
  return ring.map((p) => ({
    lat: to.lat + (p.lat - c.lat) * factor,
    lng: to.lng + (p.lng - c.lng) * factor,
  }));
}

/** Polygone approchant un cercle (affichage sur la carte, stockage PostGIS). */
export function circleRing(center: LatLng, radiusM: number, steps = 64): LatLng[] {
  const kLat = radiusM / 110_574;
  const kLng = radiusM / (111_320 * Math.cos(rad(center.lat)));
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI;
    return { lat: center.lat + kLat * Math.sin(a), lng: center.lng + kLng * Math.cos(a) };
  });
}
