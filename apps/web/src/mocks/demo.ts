/**
 * Données de démonstration du lot 0 — remplacées par l'API au lot 3.
 * Elles reprennent le troupeau fictif de la maquette (Ferme Keur Moussa).
 */
import type { AnimalStatus } from '@xellou/shared';
import type { Species } from '../components/AnimalPhoto';

export interface DemoAnimal {
  id: string;
  name: string;
  species: Species;
  breed: string;
  status: AnimalStatus;
  /** Ce qui se passe, en une phrase (règle KISS n°1). */
  issue?: { title: string; detail: string; action: 'locate' | 'callVet' };
}

export const demoHerd: DemoAnimal[] = [
  {
    id: 'a1',
    name: 'Teranga',
    species: 'ovin',
    breed: 'Ladoum',
    status: 'alert',
    issue: {
      title: 'Teranga est malade',
      detail: 'Elle a de la fièvre et ne bouge presque plus.',
      action: 'callVet',
    },
  },
  {
    id: 'a2',
    name: 'Bamba',
    species: 'ovin',
    breed: 'Ladoum',
    status: 'alert',
    issue: {
      title: 'La sangle de Bamba a été coupée',
      detail: 'Il est hors de la zone, à 1,8 km. Il bouge.',
      action: 'locate',
    },
  },
  { id: 'a3', name: 'Mame Diarra', species: 'ovin', breed: 'Ladoum', status: 'watch' },
  { id: 'a4', name: 'Coumba', species: 'bovin', breed: 'Gobra', status: 'watch' },
  { id: 'a5', name: 'Fatou', species: 'caprin', breed: 'Chèvre du Sahel', status: 'off' },
  { id: 'a6', name: 'Ndiaga', species: 'ovin', breed: 'Touabire', status: 'ok' },
  { id: 'a7', name: 'Sokhna', species: 'ovin', breed: 'Ladoum', status: 'ok' },
  { id: 'a8', name: 'Serigne', species: 'ovin', breed: 'Ladoum', status: 'ok' },
  { id: 'a9', name: 'Yaay Boy', species: 'ovin', breed: 'Peul-peul', status: 'ok' },
  { id: 'a10', name: 'Modou', species: 'bovin', breed: 'Zébu Gobra', status: 'ok' },
  { id: 'a11', name: 'Awa', species: 'caprin', breed: 'Chèvre rousse', status: 'ok' },
  { id: 'a12', name: 'Lamine', species: 'ovin', breed: 'Touabire', status: 'ok' },
  { id: 'a13', name: 'Khady', species: 'ovin', breed: 'Ladoum', status: 'ok' },
  { id: 'a14', name: 'Saliou', species: 'bovin', breed: 'Ndama', status: 'ok' },
];

/** Abonnement payé jusqu'au 23/12/2026 (maquette). */
export const demoPaidUntil = new Date('2026-12-23T00:00:00Z');
