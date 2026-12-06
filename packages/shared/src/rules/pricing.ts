/**
 * Tarifs — CDC §7B (RG-15). Le prix par bête dépend du nombre total de bêtes équipées.
 */
export interface PricingTier {
  id: 'particulier' | 'ferme_moyenne' | 'grande_ferme' | 'cooperative';
  minAnimals: number;
  maxAnimals: number | null;
  pricePerAnimalMonthFcfa: number;
}

export const PRICING_TIERS: readonly PricingTier[] = [
  { id: 'particulier', minAnimals: 1, maxAnimals: 3, pricePerAnimalMonthFcfa: 3500 },
  { id: 'ferme_moyenne', minAnimals: 4, maxAnimals: 10, pricePerAnimalMonthFcfa: 2500 },
  { id: 'grande_ferme', minAnimals: 11, maxAnimals: 25, pricePerAnimalMonthFcfa: 1800 },
  { id: 'cooperative', minAnimals: 26, maxAnimals: null, pricePerAnimalMonthFcfa: 1200 },
];

export function tierFor(animalCount: number): PricingTier {
  if (!Number.isInteger(animalCount) || animalCount < 1) {
    throw new RangeError(`Nombre de bêtes invalide : ${animalCount}`);
  }
  const tier = PRICING_TIERS.find(
    (t) => animalCount >= t.minAnimals && (t.maxAnimals === null || animalCount <= t.maxAnimals),
  );
  if (!tier) throw new RangeError(`Aucun palier pour ${animalCount} bêtes`);
  return tier;
}

/** Montant mensuel total en FCFA. Ex. 14 bêtes → 14 × 1 800 = 25 200 FCFA. */
export function monthlyTotalFcfa(animalCount: number): number {
  return animalCount * tierFor(animalCount).pricePerAnimalMonthFcfa;
}
