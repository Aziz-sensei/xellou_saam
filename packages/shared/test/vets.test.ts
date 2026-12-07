import { describe, expect, it } from 'vitest';
import { rankVets, vetAvailability, vetScore, vetShareText, type VetSlot } from '../src/index.js';

// Lundi 7 décembre 2026 (Dakar = UTC).
const at = (iso: string) => new Date(iso);
const WEEK: VetSlot[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opens: '08:00',
  closes: weekday === 6 ? '13:00' : '18:00',
}));

describe('disponibilité d’un vétérinaire', () => {
  it('ouvert pendant ses horaires, avec l’heure de fermeture', () => {
    expect(vetAvailability(WEEK, false, at('2026-12-07T10:00:00Z'))).toEqual({ state: 'open', closesAt: '18:00' });
  });
  it('fermé le soir : prochaine ouverture le lendemain matin', () => {
    expect(vetAvailability(WEEK, false, at('2026-12-07T19:00:00Z'))).toEqual({
      state: 'closed',
      opensAt: { weekday: 2, time: '08:00' },
    });
  });
  it('fermé tôt le matin : ouvre le jour même', () => {
    expect(vetAvailability(WEEK, false, at('2026-12-07T06:00:00Z'))).toEqual({
      state: 'closed',
      opensAt: { weekday: 1, time: '08:00' },
    });
  });
  it('dimanche : ouvre lundi ; de garde = disponible hors des heures', () => {
    expect(vetAvailability(WEEK, false, at('2026-12-13T10:00:00Z'))).toMatchObject({ opensAt: { weekday: 1 } });
    expect(vetAvailability(WEEK, true, at('2026-12-13T10:00:00Z'))).toEqual({ state: 'on_duty' });
  });
  it('la fermeture est exclue (18:00 = fermé), sans horaires = fermé sans date', () => {
    expect(vetAvailability(WEEK, false, at('2026-12-07T18:00:00Z')).state).toBe('closed');
    expect(vetAvailability([], false, at('2026-12-07T10:00:00Z'))).toEqual({ state: 'closed', opensAt: null });
  });
});

describe('choix des vétérinaires (RG‑19)', () => {
  const farm = { lat: 14.79, lng: -16.92 };
  const near = (dKm: number) => ({ lat: farm.lat, lng: farm.lng + dKm / (111.32 * Math.cos((farm.lat * Math.PI) / 180)) });
  const open = { state: 'open' as const, closesAt: '18:00' };
  const closed = { state: 'closed' as const, opensAt: null };
  it('les disponibles qui couvrent la ferme passent devant, même plus loin', () => {
    const r = rankVets(farm, [
      { id: 'proche-ferme', location: near(3), coverageKm: 30, rating: 4.8, responseMin: 10, availability: closed },
      { id: 'loin-ouvert', location: near(20), coverageKm: 30, rating: 4.5, responseMin: 20, availability: open },
      { id: 'hors-zone', location: near(40), coverageKm: 30, rating: 5, responseMin: 5, availability: open },
    ]);
    expect(r.map((v) => v.id)).toEqual(['loin-ouvert', 'hors-zone', 'proche-ferme']);
    expect(r[0]!.distanceKm).toBeCloseTo(20, 0);
    expect(r[1]!.covers).toBe(false);
  });
  it('à disponibilité égale : distance, délai de réponse et note', () => {
    expect(vetScore(10, 4, 20)).toBe(20);
    expect(vetScore(10, 4.6, 20)).toBe(17);
    const r = rankVets(farm, [
      { id: 'lent', location: near(5), coverageKm: 30, rating: 4, responseMin: 60, availability: open },
      { id: 'rapide', location: near(10), coverageKm: 30, rating: 4.7, responseMin: 10, availability: open },
    ]);
    expect(r.map((v) => v.id)).toEqual(['rapide', 'lent']);
  });
  it('sans position de ferme : pas de distance, tout le monde couvre', () => {
    const r = rankVets(null, [{ id: 'a', location: farm, coverageKm: 1, rating: null, responseMin: null, availability: open }]);
    expect(r[0]).toMatchObject({ distanceKm: null, covers: true });
  });
});

describe('fiche envoyée au vétérinaire', () => {
  it('l’essentiel en un SMS', () => {
    const s = vetShareText({
      animalName: 'Teranga',
      species: 'Ovin',
      breed: 'Ladoum',
      ageText: '3 ans',
      problem: 'Fièvre et ne bouge presque plus',
      tempC: 40.2,
      farmName: 'Ferme Keur Moussa',
      breederName: 'Moussa Ndiaye',
      breederPhone: '+221770000001',
      farm: { lat: 14.79, lng: -16.92 },
    });
    expect(s).toContain('Fiche : Teranga, Ovin Ladoum, 3 ans.');
    expect(s).toContain('Dernière T° : 40,2 °C.');
    expect(s).toContain('Moussa Ndiaye (+221770000001), Ferme Keur Moussa.');
    expect(s).toContain('openstreetmap.org/?mlat=14.79000');
  });
});
