import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useApi } from '../lib/useApi';
import type { AnimalSummary, Farm, Page } from '../lib/herd';

interface HerdValue {
  animals: AnimalSummary[];
  farms: Farm[];
  loading: boolean;
  error: unknown;
  /** Au moins une bête urgente ou volée : point rouge sur l'accueil et la cloche. */
  hasUrgent: boolean;
  reload: () => void;
}

const HerdContext = createContext<HerdValue | null>(null);

/** Troupeau et fermes de l'éleveur connecté, chargés une fois pour tout l'Espace Éleveur. */
export function HerdProvider({ children }: { children: ReactNode }) {
  const animals = useApi<Page<AnimalSummary>>('/animals?limit=200');
  const farms = useApi<Farm[]>('/farms');
  const reloadAnimals = animals.reload;
  const reloadFarms = farms.reload;
  const value = useMemo<HerdValue>(() => {
    const list = animals.data?.items ?? [];
    return {
      animals: list,
      farms: farms.data ?? [],
      loading: (animals.loading && !animals.data) || (farms.loading && !farms.data),
      error: animals.error ?? farms.error,
      hasUrgent: list.some((a) => a.status === 'alert' || a.lifeStatus === 'stolen'),
      reload: () => {
        reloadAnimals();
        reloadFarms();
      },
    };
  }, [
    animals.data,
    animals.loading,
    animals.error,
    farms.data,
    farms.loading,
    farms.error,
    reloadAnimals,
    reloadFarms,
  ]);
  return <HerdContext.Provider value={value}>{children}</HerdContext.Provider>;
}

export function useHerd(): HerdValue {
  const ctx = useContext(HerdContext);
  if (!ctx) throw new Error('useHerd doit être utilisé dans HerdProvider');
  return ctx;
}
