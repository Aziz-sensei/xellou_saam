import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  CircleCheck,
  Clock,
  Languages,
  MessageCircle,
  Moon,
  Navigation,
  Phone,
  Send,
  SendHorizontal,
  Star,
} from 'lucide-react';
import { alertAction, formatFcfa, type LatLng } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { buttonClass } from '../../components/Button';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { alertText, errorMessage, type AnimalSummary } from '../../lib/herd';
import {
  availabilityText,
  directionsLink,
  initials,
  km,
  languagesText,
  telLink,
  whatsappLink,
  type NearbyVet,
} from '../../lib/vets';
import { useAuth } from '../../auth/AuthProvider';

interface Nearby {
  farmLocated: boolean;
  farm: LatLng | null;
  items: NearbyVet[];
}

/** La bête pour qui l'éleveur appelle : celle de l'adresse (?bete=), sinon la plus malade. */
function useSickAnimal(animals: AnimalSummary[], id: string | null) {
  return useMemo(() => {
    if (id) return animals.find((a) => a.id === id) ?? null;
    return (
      animals.find((a) => a.lifeStatus === 'active' && a.topAlert && alertAction(a.topAlert.type) === 'callVet') ??
      null
    );
  }, [animals, id]);
}

/** Vétérinaire (écran B7, maquette retenue) : les plus indiqués d'abord, appeler en un geste. */
export function VetPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { farms, animals, loading: herdLoading } = useHerd();
  const farm = farms[0];
  const [params] = useSearchParams();
  const sick = useSickAnimal(animals, params.get('bete'));
  const [share, setShare] = useState(true);
  const [sent, setSent] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const { data, error, loading, reload } = useApi<Nearby>(farm ? `/vets/nearby?farmId=${farm.id}` : null);

  if (herdLoading || (loading && !data)) {
    return (
      <FarmerPage title={t('nav.vet')}>
        <Skeleton rows={4} />
      </FarmerPage>
    );
  }
  if (!data) {
    return (
      <FarmerPage title={t('nav.vet')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const available = data.items.filter((v) => v.available);
  const closed = data.items.filter((v) => !v.available);
  const best = available[0];
  const say = best
    ? t('vets.say', {
        count: available.length,
        name: best.fullName,
        where: best.distanceKm !== null ? `, ${t('vets.at', { km: km(best.distanceKm) })}` : '',
      })
    : t('vets.noneAvailable');

  /** Noté côté serveur (et fiche envoyée) ; l'appel ou WhatsApp part sans attendre. */
  function contact(v: NearbyVet, channel: 'call' | 'whatsapp' | 'directions') {
    setSent(null);
    const withSheet = share && !!sick && channel !== 'directions';
    void api<{ shared: boolean }>(`/vets/${v.id}/contact`, {
      method: 'POST',
      body: { channel, share: withSheet, ...(sick ? { animalId: sick.id } : { farmId: farm?.id }) },
    }).then(
      (r) => r.shared && sick && setSent({ tone: 'success', text: t('vets.sheetSent', { name: sick.name, vet: v.fullName }) }),
      (e: unknown) => withSheet && setSent({ tone: 'error', text: errorMessage(t, e) }),
    );
  }

  const greeting = (v: NearbyVet) =>
    t('vets.waGreeting', {
      me: user?.fullName ?? '',
      farm: farm?.name ?? '',
      about: sick?.topAlert ? alertText(t, sick.name, sick.topAlert).title : '',
      vet: v.fullName,
    }).trim();

  const card = (v: NearbyVet) => (
    <li key={v.id} className="card grid gap-4 p-4 md:p-5">
      <div className="flex items-start gap-4">
        <span className="grid size-14 flex-none place-items-center rounded-2xl bg-info-soft font-display text-xl font-semibold text-info md:size-16 md:text-2xl">
          {initials(v.fullName)}
        </span>
        <div className="min-w-0">
          <h3 className="text-[21px] leading-tight font-bold">{v.fullName}</h3>
          <p className="m-0 text-ink-2">{v.clinic}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[15px] font-bold">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                v.available ? 'bg-ok-soft text-ok' : 'bg-off-soft text-off'
              }`}
            >
              {v.availability.state === 'on_duty' ? <Moon className="size-4" aria-hidden /> : v.available ? <CircleCheck className="size-4" aria-hidden /> : <Clock className="size-4" aria-hidden />}
              {availabilityText(t, v.availability)}
            </span>
            {v.distanceKm !== null && (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${v.covers ? 'bg-info-soft text-info' : 'bg-watch-soft text-watch'}`}>
                <Navigation className="size-4" aria-hidden />
                {t('vets.at', { km: km(v.distanceKm) })}
                {!v.covers && ` · ${t('vets.far')}`}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-3 py-1 text-info">
              <Languages className="size-4" aria-hidden />
              {languagesText(t, v.languages)}
            </span>
          </div>
          <p className="mt-2 mb-0 flex flex-wrap gap-x-3 text-[15px] text-ink-2">
            {v.rating !== null && (
              <span className="inline-flex items-center gap-1">
                <Star className="size-4 fill-gold text-gold" aria-hidden />
                {String(v.rating).replace('.', ',')}
              </span>
            )}
            {v.responseMin !== null && <span>{t('vets.answers', { min: v.responseMin })}</span>}
            {v.feeFcfa !== null && <span>{t('vets.fee', { fee: formatFcfa(v.feeFcfa) })}</span>}
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <a href={telLink(v.phone)} onClick={() => contact(v, 'call')} className={buttonClass({ variant: 'ok', size: 'xl' })}>
          <Phone aria-hidden />
          {t('vets.call')}
        </a>
        {v.whatsapp && (
          <a
            href={whatsappLink(v.whatsapp, greeting(v))}
            target="_blank"
            rel="noreferrer"
            onClick={() => contact(v, 'whatsapp')}
            className={buttonClass({ size: 'xl' })}
          >
            <MessageCircle aria-hidden />
            WhatsApp
          </a>
        )}
      </div>
      <a
        href={directionsLink(v.location, data.farm)}
        target="_blank"
        rel="noreferrer"
        onClick={() => contact(v, 'directions')}
        className="inline-flex min-h-11 w-fit items-center gap-2 font-bold text-forest underline-offset-4 hover:underline"
      >
        <Navigation className="size-5" aria-hidden />
        {t('vets.route')}
      </a>
    </li>
  );

  return (
    <FarmerPage title={t('nav.vet')} say={say}>
      {sick && (
        <section className="mb-5 flex flex-wrap items-center gap-4 rounded-[20px] border-2 border-alert-line bg-surface p-4 shadow-[var(--shadow-card)]">
          <AnimalPhoto
            species={sick.species}
            status={sick.status}
            size={64}
            name={sick.name}
            photoUrl={sick.photoUrl}
          />
          <div className="min-w-[10rem] flex-1">
            <h2 className="text-xl font-bold">{t('vets.for', { name: sick.name })}</h2>
            <p className="m-0 text-ink-2">
              {share ? t('vets.sheetOn') : t('vets.sheetOff')}
            </p>
          </div>
          <button
            type="button"
            aria-pressed={share}
            onClick={() => setShare((s) => !s)}
            className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 font-bold sm:w-auto ${
              share ? 'bg-ok-soft text-ok' : 'bg-off-soft text-off'
            }`}
          >
            {share ? <Send className="size-5" aria-hidden /> : <SendHorizontal className="size-5" aria-hidden />}
            {share ? t('vets.sendOn') : t('vets.sendOff')}
          </button>
        </section>
      )}

      {sent && (
        <div className="mb-4">
          <Notice tone={sent.tone}>{sent.text}</Notice>
        </div>
      )}
      {!data.farmLocated && (
        <div className="mb-4">
          <Notice tone="info">{t('vets.noFarmLocation')}</Notice>
        </div>
      )}

      <h2 className="section-title">{t('vets.availableNow')}</h2>
      {available.length ? (
        <ul className="grid gap-4">{available.map(card)}</ul>
      ) : (
        <Notice tone="info">{t('vets.noneAvailable')}</Notice>
      )}

      {closed.length > 0 && (
        <details className="card group mt-5 p-0">
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 text-lg font-bold">
            <Moon className="size-6 text-muted" aria-hidden />
            {t('vets.closedNow', { count: closed.length })}
            <ChevronDown className="size-6 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="grid gap-4 px-3 pb-4">{closed.map(card)}</ul>
        </details>
      )}
    </FarmerPage>
  );
}
