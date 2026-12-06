import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

interface State<T> {
  data?: T;
  error?: unknown;
  loading: boolean;
}

/**
 * Charge une ressource de l'API et expose chargement / erreur / rechargement.
 * Les données précédentes restent affichées pendant un rechargement (pas d'écran qui clignote).
 */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<State<T>>({ loading: !!path });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    setState((s) => ({ data: s.data, loading: true }));
    api<T>(path)
      .then((data) => alive && setState({ data, loading: false }))
      .catch(
        (error: unknown) => alive && setState((s) => ({ data: s.data, error, loading: false })),
      );
    return () => {
      alive = false;
    };
  }, [path, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  const setData = useCallback((data: T) => setState({ data, loading: false }), []);
  return { ...state, reload, setData };
}
