import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  ChevronRight,
  CircleCheck,
  Clock,
  FileText,
  MapPin,
  Phone,
  Plus,
} from 'lucide-react';
import { alertAction, daysRemaining, type AnimalStatus } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto, SpeciesTile } from '../../components/AnimalPhoto';
import { AnimalStatePill, STATUS_META } from '../../components/Status';
import { ButtonLink, buttonClass } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useHerd } from '../../farmer/HerdContext';
import { PlanBanner } from '../../components/PlanBanner';
import { OffersBanner } from '../../components/OffersBanner';
import { alertText, type AnimalSummary } from '../../lib/herd';
import { timeAgo } from '../../lib/fleet';

const ORDER: Record<AnimalStatus, number> = { alert: 0, watch: 1, off: 2, ok: 3 };
const HERD_ORDER: AnimalStatus[] = ['ok', 'watch', 'alert', 'off'];
const BAR: Record<AnimalStatus, string> = { ok: 'bg-ok', watch: 'bg-watch', alert: 'bg-alert', off: 'bg-off' };

/**
 * Le troupeau en une barre : une part par état, dans l'ordre fixe « va bien → sans signal »,
 * avec le nombre et le mot écrits dessous (jamais la couleur seule). Chaque ligne mène au filtre.
 */
function HerdBar({ counts }: { counts: Record<AnimalStatus, number> }) {
  const { t } = useTranslation();
  const total = HERD_ORDER.reduce((n, s) => n + counts[s], 0);
  if (!total) return null;
  return (
    <div className="grid gap-4">
      <div
        className="flex h-6 gap-0.5 overflow-hidden rounded-sm border-[1.5px] border-ink bg-surface"
        role="img"
        aria-label={HERD_ORDER.filter((s) => counts[s]).map((s) => `${counts[s]} ${t(`status.${s}`)}`).join(', ')}
      >
        {HERD_ORDER.filter((s) => counts[s]).map((s) => (
          <i key={s} className={`block h-full ${BAR[s]}`} style={{ flex: counts[s] }} />
        ))}
      </div>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-4 gap-y-1 p-0 min-[360px]:grid-cols-2">
        {HERD_ORDER.map((s) => {
          const { icon: Icon } = STATUS_META[s];
          return (
            <li key={s}>
              <Link
                to={`/eleveur/betes?etat=${s}`}
                className={`flex min-h-11 items-center gap-2 rounded-md font-bold hover:underline ${TEXT[s]}`}
              >
                <Icon className="size-5 flex-none" aria-hidden />
                <span className="font-display text-2xl leading-none text-ink">{counts[s]}</span>
                {t(`status.${s}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
const TEXT: Record<AnimalStatus, string> = { ok: 'text-ok', watch: 'text-watch', alert: 'text-alert', off: 'text-off' };

/** Ce qui demande l'éleveur maintenant : bêtes urgentes et bêtes volées. */
function useTodo(animals: AnimalSummary[]) {
  const { t } = useTranslation();
  return animals
    .filter((a) => a.lifeStatus === 'stolen' || a.status === 'alert')
    .sort((a, b) => Number(b.lifeStatus === 'stolen') - Number(a.lifeStatus === 'stolen'))
    .map((a) => {
      if (a.lifeStatus === 'stolen') {
        return {
          a,
          title: t('home.stolen', { name: a.name, context: a.sex }),
          detail: t('home.stolenDetail'),
          action: 'check' as const,
        };
      }
      const text = a.topAlert
        ? alertText(t, a.name, a.topAlert)
        : { title: a.name, detail: t('status.alert') };
      return { a, ...text, action: a.topAlert ? alertAction(a.topAlert.type) : ('check' as const) };
    });
}

/** Vrai sur les petits téléphones (moins de 400 px de large). */
function useNarrow() {
  const query = '(max-width: 399px)';
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const { animals, farms, loading, error, reload } = useHerd();
  const todo = useTodo(animals);
  const narrow = useNarrow();

  if (loading) {
    return (
      <FarmerPage title={t('nav.home')}>
        <Skeleton rows={4} />
      </FarmerPage>
    );
  }
  if (error && !animals.length) {
    return (
      <FarmerPage title={t('nav.home')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const active = animals.filter((a) => a.lifeStatus === 'active');
  const counts = Object.fromEntries(
    HERD_ORDER.map((st) => [st, active.filter((a) => a.status === st).length]),
  ) as Record<AnimalStatus, number>;
  const ok = counts.ok;
  const watch = counts.watch + counts.off;
  const paidUntil = farms[0]?.paidUntil ? new Date(farms[0].paidUntil) : null;
  const days = paidUntil ? Math.max(0, daysRemaining(paidUntil, new Date())) : null;
  const sorted = [...animals].sort(
    (a, b) =>
      Number(b.lifeStatus === 'stolen') - Number(a.lifeStatus === 'stolen') ||
      ORDER[a.status] - ORDER[b.status] ||
      a.name.localeCompare(b.name),
  );

  const headline = todo.length ? t('home.needYou', { count: todo.length }) : t('home.allGood');
  const others = t('home.others', { ok, watch });
  const spoken = [headline, ...todo.map((x) => x.title), others].join('. ');

  return (
    <FarmerPage title={t('nav.home')}>
      <PlanBanner state={farms[0]?.subscriptionState ?? null} paidUntil={farms[0]?.paidUntil ?? null} />
      <OffersBanner />
      {animals.length > 0 && (
        <section
          className={`-mx-3.5 -mt-4 grid gap-4 px-4 pt-6 pb-5 text-white md:mx-0 md:mt-0 md:grid-cols-[1fr_auto] md:items-end md:rounded-lg md:p-7 ${
            todo.length ? 'bg-alert' : 'bg-nuit'
          }`}
        >
          <div>
            <h2 className="flex items-start gap-3 font-display text-4xl font-bold md:text-[3.25rem]">
              {!todo.length && <CircleCheck className="mt-1 size-9 flex-none" aria-hidden />}
              {headline}
            </h2>
            <p className="mt-2 text-lg">{others}</p>
          </div>
          <div>
            <ListenButton text={spoken} onDark />
          </div>
        </section>
      )}

      {animals.length === 0 && (
        <div className="grid justify-items-start gap-4 border-y border-line py-8">
          <SpeciesTile species="ovin" size={96} />
          <h2 className="font-display text-3xl font-bold">{t('home.empty')}</h2>
          <ButtonLink to="/eleveur/betes/nouvelle" variant="primary" size="xl">
            <Plus aria-hidden />
            {t('home.addFirst')}
          </ButtonLink>
        </div>
      )}

      {todo.length > 0 && (
        <>
          <h2 className="section-title">{t('home.todo')}</h2>
          <ul className="-mx-3.5 m-0 list-none divide-y divide-line border-y border-line bg-surface p-0 md:mx-0 md:rounded-lg md:border">
            {todo.map(({ a, title, detail, action }) => (
              <li
                key={a.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-4 px-4 pt-4 pb-5 sm:gap-x-5 md:grid-cols-[auto_1fr_minmax(260px,auto)] md:px-5"
              >
                <Link to={`/eleveur/betes/${a.id}`} aria-label={a.name} className="pr-3 pb-3">
                  <AnimalPhoto
                    species={a.species}
                    size={narrow ? 60 : 76}
                    name={a.name}
                    photoUrl={a.photoUrl}
                    collar={a.collar?.serial}
                    stolen={a.lifeStatus === 'stolen'}
                  />
                </Link>
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <AnimalStatePill animal={a} size="sm" />
                    {a.topAlert && (
                      <span className="inline-flex items-center gap-1 text-sm text-muted">
                        <Clock className="size-4" aria-hidden />
                        {timeAgo(t, a.topAlert.raisedAt)}
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="mt-0.5 text-ink-2">{detail}</p>
                </div>
                <div className="col-span-2 flex md:col-span-1">
                  {action === 'callVet' ? (
                    <ButtonLink to={`/eleveur/veterinaire?bete=${a.id}`} variant="primary" size="xl" className="flex-1">
                      <Phone aria-hidden />
                      {t('actions.callVet')}
                    </ButtonLink>
                  ) : action === 'locate' ? (
                    <ButtonLink to={`/eleveur/carte?bete=${a.id}`} variant="danger" size="xl" className="flex-1">
                      <MapPin aria-hidden />
                      {t('actions.locate')}
                    </ButtonLink>
                  ) : (
                    <ButtonLink to={`/eleveur/betes/${a.id}`} size="xl" className="flex-1">
                      <FileText aria-hidden />
                      {t('actions.check')}
                    </ButtonLink>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {animals.length > 0 && (
        <div className="grid gap-x-10 md:grid-cols-[1.4fr_1fr]">
          <section>
            <h2 className="section-title">
              {t('home.herd')} · {active.length}
            </h2>
            <HerdBar counts={counts} />
          </section>
          <section>
            <h2 className="section-title">{t('nav.pay')}</h2>
            <Link
              to="/eleveur/payer"
              className="flex min-h-16 items-center gap-4 border-y border-line py-3 hover:bg-line-2/60"
            >
              <CalendarCheck className="size-8 flex-none text-nuit" aria-hidden />
              <div className="min-w-0 flex-1">
                <b className="block font-display text-4xl leading-none">
                  {days === null ? '—' : t('home.paidDays', { count: days })}
                </b>
                <span className="text-ink-2">
                  {days === null
                    ? t('home.noSubscription')
                    : `${t('home.paid')}, ${t('home.paidUntil', {
                        date: paidUntil!.toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }),
                      })}`}
                </span>
              </div>
              <ChevronRight className="size-6 flex-none text-muted" aria-hidden />
            </Link>
          </section>
        </div>
      )}

      {animals.length > 0 && (
        <>
          <h2 className="section-title">
            {t('home.myAnimals')}
            <Link
              to="/eleveur/betes"
              className={buttonClass({ size: 'sm', className: 'ml-auto font-sans tracking-normal normal-case' })}
            >
              {t('home.seeAll')}
              <ChevronRight aria-hidden />
            </Link>
          </h2>
          <div className="-mx-3.5 flex gap-5 overflow-x-auto px-3.5 pt-1 pb-4 md:mx-0 md:px-0">
            {sorted.map((a) => (
              <Link
                key={a.id}
                to={`/eleveur/betes/${a.id}`}
                className="grid min-w-24 flex-none justify-items-center gap-2 pr-3 text-center leading-tight font-bold"
              >
                <AnimalPhoto
                  species={a.species}
                  size={80}
                  name={a.name}
                  photoUrl={a.photoUrl}
                  collar={a.collar?.serial}
                  stolen={a.lifeStatus === 'stolen'}
                />
                <span>{a.name}</span>
                <AnimalStatePill animal={a} size="sm" />
              </Link>
            ))}
          </div>
        </>
      )}
    </FarmerPage>
  );
}
