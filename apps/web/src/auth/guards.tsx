import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Logo } from '../components/Logo';
import { isStaff, useAuth } from './AuthProvider';

function Splash() {
  return (
    <div
      className="grid min-h-dvh place-items-center bg-canvas"
      role="status"
      aria-label="Chargement"
    >
      <span className="animate-pulse">
        <Logo size={64} />
      </span>
    </div>
  );
}

/** Espace Éleveur : connexion par téléphone obligatoire. L'équipe est renvoyée vers l'administration. */
export function RequireBreeder({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous')
    return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  if (isStaff(user)) return <Navigate to="/admin" replace />;
  return <>{children}</>;
}

/** Espace Admin : réservé à l'équipe Xellou Sam. */
export function RequireStaff({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status === 'anonymous')
    return <Navigate to="/admin/connexion" replace state={{ from: location.pathname }} />;
  if (!isStaff(user)) return <Navigate to="/eleveur" replace />;
  return <>{children}</>;
}

/** Pages de connexion : si déjà connecté, aller directement dans son espace. */
export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'authenticated')
    return <Navigate to={isStaff(user) ? '/admin' : '/eleveur'} replace />;
  return <>{children}</>;
}
