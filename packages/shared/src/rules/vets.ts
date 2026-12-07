/**
 * Vétérinaires (M8) : disponibilité et choix des plus proches (RG‑19).
 * Heures au fuseau Africa/Dakar (UTC+0, sans heure d'été).
 */
import { haversineKm, type LatLng } from './geo.js';

export interface VetSlot {
  /** 0 = dimanche … 6 = samedi. */
  weekday: number;
  opens: string; // « 08:00 »
  closes: string; // « 18:00 »
}

export const VET_RULES = {
  /**
   * Classement (RG‑19, valeurs proposées à valider) : d'abord les vétérinaires disponibles
   * (ouverts, ou de garde hors des heures d'ouverture) qui couvrent la ferme, puis un score
   * où 1 km compte comme 1 point, 2 minutes de délai de réponse comme 1 point,
   * et chaque dixième de note au‑dessus de 4 retire 0,5 point.
   */
  minutesPerPoint: 2,
  ratingBonusPerTenth: 0.5,
  ratingReference: 4,
  /** Délai de réponse supposé quand il n'est pas connu. */
  defaultResponseMin: 30,
  defaultRating: 4,
  /** Couverture proposée par défaut à l'inscription d'un vétérinaire. */
  defaultCoverageKm: 30,
  maxCoverageKm: 150,
} as const;

export type VetAvailability =
  | { state: 'open'; closesAt: string }
  | { state: 'on_duty' }
  | { state: 'closed'; opensAt: { weekday: number; time: string } | null };

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

export const isValidTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Ouvert maintenant, de garde (hors heures d'ouverture), ou fermé avec la prochaine ouverture. */
export function vetAvailability(slots: readonly VetSlot[], onDuty: boolean, now: Date): VetAvailability {
  const day = now.getUTCDay();
  const min = now.getUTCHours() * 60 + now.getUTCMinutes();
  const open = slots.find((s) => s.weekday === day && toMin(s.opens) <= min && min < toMin(s.closes));
  if (open) return { state: 'open', closesAt: open.closes };
  if (onDuty) return { state: 'on_duty' };
  for (let k = 0; k < 8; k++) {
    const wd = (day + k) % 7;
    const next = slots
      .filter((s) => s.weekday === wd && (k > 0 || toMin(s.opens) > min))
      .sort((a, b) => toMin(a.opens) - toMin(b.opens))[0];
    if (next) return { state: 'closed', opensAt: { weekday: wd, time: next.opens } };
  }
  return { state: 'closed', opensAt: null };
}

export interface VetCandidate {
  id: string;
  location: LatLng;
  coverageKm: number;
  rating: number | null;
  responseMin: number | null;
  availability: VetAvailability;
}

/** Score RG‑19 (plus petit = mieux). */
export function vetScore(distanceKm: number, rating: number | null, responseMin: number | null): number {
  const r = rating ?? VET_RULES.defaultRating;
  const resp = responseMin ?? VET_RULES.defaultResponseMin;
  return (
    distanceKm +
    resp / VET_RULES.minutesPerPoint -
    (r - VET_RULES.ratingReference) * 10 * VET_RULES.ratingBonusPerTenth
  );
}

/**
 * Classement RG‑19 : distance (Haversine) → disponibilité → note et temps de réponse.
 * Retourne les candidats avec leur distance, s'ils couvrent la ferme, et leur rang.
 */
export function rankVets<T extends VetCandidate>(farm: LatLng | null, vets: readonly T[]) {
  const rows = vets.map((v) => {
    const distanceKm = farm ? Math.round(haversineKm(farm, v.location) * 10) / 10 : null;
    const covers = distanceKm === null ? true : distanceKm <= v.coverageKm;
    const available = v.availability.state !== 'closed';
    return { ...v, distanceKm, covers, available, score: vetScore(distanceKm ?? 0, v.rating, v.responseMin) };
  });
  const group = (r: (typeof rows)[number]) => (r.available && r.covers ? 0 : r.available ? 1 : r.covers ? 2 : 3);
  return rows.sort((a, b) => group(a) - group(b) || a.score - b.score);
}

export interface VetShareInput {
  animalName: string;
  species: string;
  breed: string;
  ageText: string | null;
  problem: string | null;
  tempC: number | null;
  farmName: string;
  breederName: string;
  breederPhone: string | null;
  farm: LatLng | null;
}

/**
 * Fiche envoyée au vétérinaire que l'éleveur appelle (partage de fiche, B7) :
 * l'essentiel en un SMS, en français (langue de travail des vétérinaires).
 */
export function vetShareText(s: VetShareInput): string {
  const who = [s.animalName, `${s.species} ${s.breed}`.trim(), s.ageText].filter(Boolean).join(', ');
  const parts = [`Xellou Sam — Fiche : ${who}.`];
  if (s.problem) parts.push(`${s.problem}.`);
  if (s.tempC !== null) parts.push(`Dernière T° : ${String(s.tempC).replace('.', ',')} °C.`);
  parts.push(`Éleveur : ${s.breederName}${s.breederPhone ? ` (${s.breederPhone})` : ''}, ${s.farmName}.`);
  if (s.farm) {
    parts.push(`Ferme : https://www.openstreetmap.org/?mlat=${s.farm.lat.toFixed(5)}&mlon=${s.farm.lng.toFixed(5)}#map=16/${s.farm.lat.toFixed(5)}/${s.farm.lng.toFixed(5)}`);
  }
  return parts.join(' ');
}
