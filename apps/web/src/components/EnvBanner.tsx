import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlaskConical } from 'lucide-react';
import { api } from '../lib/api';

interface PlatformEnv {
  appEnv: 'local' | 'staging' | 'production';
  demo: boolean;
}

/**
 * Préproduction en ligne (lot 10) : bandeau permanent pour que personne ne croie qu'un SMS
 * ou un paiement est réel. Rien ne s'affiche en local ni en production.
 */
export function EnvBanner() {
  const { t } = useTranslation();
  const [env, setEnv] = useState<PlatformEnv | null>(null);
  useEffect(() => {
    api<PlatformEnv>('/meta/env', { auth: false })
      .then(setEnv)
      .catch(() => undefined);
  }, []);
  if (env?.appEnv !== 'staging') return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-gold-soft px-3 py-1.5 text-center text-[14px] font-bold text-[#6B4A0E] print:hidden"
    >
      <FlaskConical className="size-4 flex-none" aria-hidden />
      {t('envBanner')}
    </div>
  );
}
