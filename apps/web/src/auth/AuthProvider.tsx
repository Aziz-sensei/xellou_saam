import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  logoutRequest,
  type Me,
  refreshSession,
  type SessionResponse,
  setAccessToken,
  setSessionLostHandler,
} from '../lib/api';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: Status;
  user: Me | null;
  /** À appeler après une connexion réussie. */
  signIn: (session: SessionResponse) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<Me | null>(null);

  const signIn = useCallback((s: SessionResponse) => {
    setAccessToken(s.accessToken);
    setUser(s.user);
    setStatus('authenticated');
  }, []);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus('anonymous');
  }, []);

  const signOut = useCallback(async () => {
    await logoutRequest();
    clear();
  }, [clear]);

  // Au chargement : reprendre la session existante (cookie httpOnly) si elle est encore valide.
  useEffect(() => {
    let alive = true;
    setSessionLostHandler(clear);
    void refreshSession().then((s) => {
      if (!alive) return;
      if (s) signIn(s);
      else clear();
    });
    return () => {
      alive = false;
      setSessionLostHandler(null);
    };
  }, [signIn, clear]);

  const value = useMemo(() => ({ status, user, signIn, signOut }), [status, user, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return ctx;
}

export const isStaff = (u: Me | null) => !!u && !u.role.startsWith('breeder_');
