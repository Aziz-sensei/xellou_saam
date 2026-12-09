import { useEffect, useState } from 'react';
import { api } from './api';

/** Photos déjà chargées (adresse API → adresse locale) : pas de nouveau téléchargement en changeant d'écran. */
const cache = new Map<string, Promise<string>>();

/**
 * Les photos des bêtes ne sont pas publiques : elles sont lues avec le jeton de session,
 * puis affichées depuis une adresse locale au navigateur.
 */
export function useAuthedImage(path: string | null | undefined): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!path) {
      // Plus de photo à charger : on efface l'ancienne (même effet que le chargement réseau ci-dessous).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSrc(null);
      return;
    }
    let alive = true;
    let p = cache.get(path);
    if (!p) {
      p = api<Blob>(path, { as: 'blob' }).then((b) => URL.createObjectURL(b));
      p.catch(() => cache.delete(path));
      cache.set(path, p);
    }
    p.then((url) => alive && setSrc(url)).catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [path]);
  return src;
}
