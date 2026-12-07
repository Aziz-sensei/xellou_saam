import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useApi } from '../lib/useApi';
import { useLiveReload } from '../lib/realtime';
import type { AnimalSummary, Farm, Page } from '../lib/herd';

interface HerdValue {
  animals: AnimalSummary[];
  farms: Farm[];
  loading: boolean;
  error: unknown;
  /** Au moins une bête urgente ou volée : point rouge sur l'accueil et la cloche. */
  hasUrgent: boolean;
  /** Messages non lus (cloche). */
  unread: number;
  reloadUnread: () => void;
  reload: () => void;
}

const HerdContext = createContext<HerdValue | null>(null);

/** Troupeau et fermes de l'éleveur connecté, chargés une fois pour tout l'Espace Éleveur. */
export function HerdProvider({ children }: { children: ReactNode }) {
  const animals = useApi<Page<AnimalSummary>>('/animals?limit=200');
  const farms = useApi<Farm[]>('/farms');
  const unread = useApi<{ unread: number }>('/notifications/unread');
  const reloadAnimals = animals.reload;
  const reloadFarms = farms.reload;
  const reloadUnread = unread.reload;
  // Temps réel : une alerte ou un mouvement du troupeau rafraîchit l'état des bêtes.
  useLiveReload(['alert', 'herd', 'reconnect'], reloadAnimals);
  useLiveReload(['notification', 'reconnect'], reloadUnread, 300);
  // Paiement reçu, mode réduit… : l'état de l'abonnement des fermes se met à jour seul.
  useLiveReload(['billing', 'reconnect'], reloadFarms, 300);
  const value = useMemo<HerdValue>(() => {
    const list = animals.data?.items ?? [];
    return {
      animals: list,
      farms: farms.data ?? [],
      loading: (animals.loading && !animals.data) || (farms.loading && !farms.data),
      error: animals.error ?? farms.error,
      hasUrgent: list.some((a) => a.status === 'alert' || a.lifeStatus === 'stolen'),
      unread: unread.data?.unread ?? 0,
      reloadUnread,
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
    unread.data,
    reloadUnread,
  ]);
  return <HerdContext.Provider value={value}>{children}</HerdContext.Provider>;
}

export function useHerd(): HerdValue {
  const ctx = useContext(HerdContext);
  if (!ctx) throw new Error('useHerd doit être utilisé dans HerdProvider');
  return ctx;
}
