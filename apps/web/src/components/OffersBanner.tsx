import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Handshake } from 'lucide-react';
import { formatFcfa } from '@xellou/shared';
import { useApi } from '../lib/useApi';
import { useLiveReload } from '../lib/realtime';
import type { MyTransfers } from '../lib/transfers';

/** Accueil : une bête qu'un autre éleveur me vend attend ma réponse (RG‑13). */
export function OffersBanner() {
  const { t } = useTranslation();
  const { data, reload } = useApi<MyTransfers>('/transfers');
  useLiveReload(['transfer', 'reconnect'], reload);
  const offers = data?.incoming ?? [];
  if (!offers.length) return null;
  return (
    <div className="mb-4 grid gap-3">
      {offers.map((o) => (
        <Link
          key={o.id}
          to={`/eleveur/achats/${o.id}`}
          className="flex items-center gap-4 rounded-3xl border-2 border-gold bg-gold-soft p-4 md:p-5"
        >
          <span className="grid size-14 flex-none place-items-center rounded-[18px] bg-surface text-gold">
            <Handshake className="size-8" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <b className="block text-[19px] leading-snug">{t('sale.offerTitle', { seller: o.seller.fullName, name: o.animal.name })}</b>
            <span className="text-ink-2">{t('sale.offerDetail', { amount: formatFcfa(o.feeFcfa) })}</span>
          </div>
          <ChevronRight className="size-7 flex-none text-muted" aria-hidden />
        </Link>
      ))}
    </div>
  );
}
