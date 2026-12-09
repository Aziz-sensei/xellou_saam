import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Plus, Search, ShieldAlert, type LucideIcon } from 'lucide-react';
import type { AnimalStatus } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { ButtonLink } from '../../components/Button';
import { AnimalStatePill, STATUS_META } from '../../components/Status';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useHerd } from '../../farmer/HerdContext';
import type { AnimalSummary } from '../../lib/herd';

type Filter = 'all' | AnimalStatus | 'stolen';
/** Les bêtes qui ont besoin de l'éleveur d'abord. */
const ORDER: Record<AnimalStatus, number> = { alert: 0, watch: 1, off: 2, ok: 3 };
const FILTERS: Filter[] = ['all', 'alert', 'watch', 'ok', 'off', 'stolen'];

function matches(a: AnimalSummary, f: Filter) {
  if (f === 'all') return true;
  if (f === 'stolen') return a.lifeStatus === 'stolen';
  return a.lifeStatus === 'active' && a.status === f;
}

/** Mes bêtes : toutes les bêtes en photo, filtrées par état (icône + mot + couleur). */
export function AnimalsPage() {
  const { t } = useTranslation();
  const { animals, loading, error, reload } = useHerd();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const filter = (FILTERS as string[]).includes(params.get('etat') ?? '')
    ? (params.get('etat') as Filter)
    : 'all';

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f, animals.filter((a) => matches(a, f)).length])),
    [animals],
  );
  const shown = animals
    .filter((a) => matches(a, filter))
    .filter((a) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(b.lifeStatus === 'stolen') - Number(a.lifeStatus === 'stolen') ||
        ORDER[a.status] - ORDER[b.status] ||
        a.name.localeCompare(b.name),
    );

  const say = t('animals.say', {
    count: animals.length,
    urgent: counts.alert,
    watch: (counts.watch ?? 0) + (counts.off ?? 0),
  });

  return (
    <FarmerPage title={t('animals.title')} say={say}>
      <div className="flex flex-wrap items-center gap-3">
        <ButtonLink
          to="/eleveur/betes/nouvelle"
          variant="ok"
          size="xl"
          className="w-full md:w-auto"
        >
          <Plus aria-hidden />
          {t('animals.add')}
        </ButtonLink>
        {animals.length > 6 && (
          <label className="flex h-16 min-w-0 flex-1 items-center gap-3 rounded-lg border-2 border-field bg-surface px-4 focus-within:border-ink">
            <Search className="size-6 flex-none text-muted" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('animals.search')}
              aria-label={t('animals.search')}
              className="min-w-0 flex-1 bg-transparent text-lg outline-none"
            />
          </label>
        )}
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="tablist">
        {FILTERS.filter((f) => f === 'all' || counts[f]).map((f) => {
          const Icon: LucideIcon | null =
            f === 'all' ? null : f === 'stolen' ? ShieldAlert : STATUS_META[f].icon;
          const on = f === filter;
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setParams(f === 'all' ? {} : { etat: f }, { replace: true })}
              className={`inline-flex min-h-12 flex-none items-center gap-2 rounded-lg border-2 px-4 text-base font-bold ${
                on ? 'border-ink bg-ink text-white' : 'border-field bg-surface text-ink-2 hover:border-ink'
              }`}
            >
              {Icon && <Icon className="size-5" aria-hidden />}
              {t(`animals.filters.${f}`)}
              <span className={`tabular-nums ${on ? 'text-white/80' : 'text-muted'}`}>
                {counts[f]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5">
        {loading ? (
          <Skeleton rows={4} />
        ) : error && !animals.length ? (
          <LoadError error={error} onRetry={reload} />
        ) : shown.length === 0 ? (
          <p className="m-0 border-y border-line py-8 text-lg text-ink-2">{t('animals.empty')}</p>
        ) : (
          <ul className="-mx-3.5 m-0 grid list-none border-t border-line p-0 sm:mx-0 sm:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] sm:border-l">
            {shown.map((a) => (
              <li key={a.id} className="border-b border-line bg-surface sm:border-r">
                <Link
                  to={`/eleveur/betes/${a.id}`}
                  className={`flex h-full items-center gap-4 py-4 pr-3 pl-4 hover:bg-line-2/60 sm:gap-6 ${
                    a.lifeStatus === 'stolen' ? 'bg-alert-soft' : ''
                  }`}
                >
                  <AnimalPhoto
                    species={a.species}
                    status={a.status}
                    size={72}
                    name={a.name}
                    photoUrl={a.photoUrl}
                    collar={a.collar?.serial}
                    stolen={a.lifeStatus === 'stolen'}
                  />
                  <div className="grid min-w-0 flex-1 justify-items-start gap-1">
                    <b className="truncate font-display text-2xl leading-none">{a.name}</b>
                    <span className="truncate text-ink-2">
                      {t(`species.${a.species}`)} · {a.breed}
                    </span>
                    <AnimalStatePill animal={a} size="sm" />
                  </div>
                  <ChevronRight className="size-6 flex-none text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FarmerPage>
  );
}
