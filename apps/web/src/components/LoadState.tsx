import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { Notice } from './Notice';
import { errorMessage } from '../lib/herd';

/** Chargement : blocs gris à la place du contenu (pas de texte qui saute). */
export function Skeleton({ rows = 3, className = '' }: { rows?: number; className?: string }) {
  return (
    <div className={`grid gap-3 ${className}`} aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-[18px] bg-line-2" />
      ))}
    </div>
  );
}

/** Erreur de chargement, avec un bouton pour réessayer. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3">
      <Notice tone="error">{errorMessage(t, error)}</Notice>
      <Button onClick={onRetry}>
        <RefreshCw aria-hidden />
        {t('common.retry')}
      </Button>
    </div>
  );
}
