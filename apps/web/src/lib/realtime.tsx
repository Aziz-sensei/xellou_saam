import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '../auth/AuthProvider';
import { getAccessToken, refreshSession } from './api';

/**
 * Canal temps réel (Socket.IO, /api/v1/socket.io) : alertes, messages et mouvements du troupeau
 * arrivent sans recharger la page. En lecture seule ; les actions passent par l'API.
 * Si la connexion tombe (réseau faible), Socket.IO se reconnecte tout seul ; les écrans
 * se rechargent aussi à la reconnexion pour ne rien manquer.
 */
type Listener = (data: unknown) => void;
export type LiveEvent = 'alert' | 'notification' | 'herd' | 'billing' | 'transfer' | 'reconnect';

interface RealtimeValue {
  connected: boolean;
  on: (event: LiveEvent, fn: Listener) => () => void;
}

const Ctx = createContext<RealtimeValue>({ connected: false, on: () => () => undefined });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Map<LiveEvent, Set<Listener>>());
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const emit = (event: LiveEvent, data: unknown) => listeners.current.get(event)?.forEach((fn) => fn(data));
    let wasReady = false;
    let renewing = false;
    const socket: Socket = io({
      path: '/api/v1/socket.io',
      // Évalué à chaque (re)connexion : toujours le jeton du moment.
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket', 'polling'],
    });
    socket.on('ready', () => {
      setConnected(true);
      if (wasReady) emit('reconnect', null);
      wasReady = true;
    });
    socket.on('disconnect', () => setConnected(false));
    // Jeton expiré : on renouvelle la session puis on se reconnecte (une tentative à la fois).
    socket.on('auth_error', () => {
      if (renewing) return;
      renewing = true;
      void refreshSession().then((s) => {
        renewing = false;
        if (s) socket.connect();
      });
    });
    for (const ev of ['alert', 'notification', 'herd', 'billing', 'transfer'] as const) socket.on(ev, (d: unknown) => emit(ev, d));
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      setConnected(false);
    };
  }, [userId]);

  // « on » reste la même fonction pendant toute la vie du composant (les abonnements ne sont pas refaits).
  const on = useCallback<RealtimeValue['on']>((event, fn) => {
    const set = listeners.current.get(event) ?? new Set();
    set.add(fn);
    listeners.current.set(event, set);
    return () => set.delete(fn);
  }, []);
  const value = useMemo(() => ({ connected, on }), [connected, on]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRealtime() {
  return useContext(Ctx);
}

/** Abonnement à un ou plusieurs événements ; le gestionnaire le plus récent est toujours appelé. */
export function useLive(events: LiveEvent | LiveEvent[], fn: Listener) {
  const { on } = useRealtime();
  const ref = useRef(fn);
  useLayoutEffect(() => {
    ref.current = fn;
  });
  const key = Array.isArray(events) ? events.join(',') : events;
  useEffect(() => {
    const offs = key.split(',').map((e) => on(e as LiveEvent, (d) => ref.current(d)));
    return () => offs.forEach((off) => off());
  }, [key, on]);
}

/** Rechargement groupé : plusieurs signaux rapprochés ne déclenchent qu'un seul rechargement. */
export function useLiveReload(events: LiveEvent | LiveEvent[], reload: () => void, ms = 800) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  useLive(events, () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(reload, ms);
  });
}
