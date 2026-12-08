import { useEffect } from 'react';

/** Titre de l'onglet : « Page · Xellou Sam », pour s'y retrouver entre plusieurs onglets. */
export function useDocumentTitle(title: unknown) {
  useEffect(() => {
    if (typeof title === 'string' && title) document.title = `${title} · Xellou Sam`;
  }, [title]);
}
