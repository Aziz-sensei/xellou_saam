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
