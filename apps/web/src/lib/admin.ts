import { useEffect, useState } from 'react';
import type { Me } from './api';
import type { Farm } from './herd';

export interface BreederFarm extends Pick<
  Farm,
  'id' | 'name' | 'region' | 'commune' | 'animalCount' | 'paidUntil' | 'subscriptionState'
> {}

export interface Breeder {
  id: string;
  fullName: string;
  phone: string | null;
  role: 'breeder_owner' | 'breeder_member';
  language: 'wo' | 'ff' | 'srr' | 'fr';
  status: 'active' | 'suspended';
  createdAt: string;
  farms: BreederFarm[];
  animalCount: number;
}

export interface BreederDetail extends Breeder {
  memberOf: { id: string; name: string }[];
  lastSeenAt: string | null;
}

/** Rôles de l'équipe qui peuvent modifier les données des éleveurs (comme l'API). */
export function canEdit(user: Me | null): boolean {
  return user?.role === 'super_admin' || user?.role === 'support';
}

/** Valeur retardée (recherche : on n'interroge l'API qu'après une courte pause de frappe). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}
