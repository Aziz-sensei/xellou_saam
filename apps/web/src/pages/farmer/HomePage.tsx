import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  FileText,
  MapPin,
  Phone,
  Plus,
  Siren,
  type LucideIcon,
} from 'lucide-react';
import { alertAction, daysRemaining, type AnimalStatus } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { ButtonLink, buttonClass } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useHerd } from '../../farmer/HerdContext';
import { PlanBanner } from '../../components/PlanBanner';
import { OffersBanner } from '../../components/OffersBanner';
import { alertText, type AnimalSummary } from '../../lib/herd';

const ORDER: Record<AnimalStatus, number> = { alert: 0, watch: 1, off: 2, ok: 3 };

function Tile({
  to,
  icon: Icon,
  tone,
  value,
  label,
}: {
  to: string;
  icon: LucideIcon;
  tone: string;
  value: string;
  label: string;
}) {
  return (
    <Link to={to} className="card flex items-center gap-4 p-4 md:p-5">
      <span className={`grid size-[60px] flex-none place-items-center rounded-lg ${tone}`}>
        <Icon className="size-8" aria-hidden />
      </span>
      <div>
        <b className="block font-display text-3xl leading-none font-bold">{value}</b>
        <span className="text-base font-bold text-ink-2">{label}</span>
      </div>
    </Link>
  );
}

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

export function HomePage() {
  const { t } = useTranslation();
  const { animals, farms, loading, error, reload } = useHerd();
  const todo = useTodo(animals);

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
  const ok = active.filter((a) => a.status === 'ok').length;
  const watch = active.filter((a) => a.status === 'watch' || a.status === 'off').length;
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
          className={`flex flex-wrap items-center gap-5 rounded-3xl p-5 text-white md:p-[26px] ${
            todo.length
              ? 'bg-[linear-gradient(120deg,#8E1C13,#B42318)]'
              : 'bg-[linear-gradient(120deg,#0E3B2E,#1C6A4E)]'
          }`}
        >
          <span className="grid size-[60px] flex-none place-items-center rounded-lg bg-white/15 md:size-[76px]">
            {todo.length ? (
              <Siren className="size-10" aria-hidden />
            ) : (
              <CircleCheck className="size-10" aria-hidden />
            )}
          </span>
          <div>
            <h2 className="font-display text-2xl leading-tight font-bold md:text-3xl">
              {headline}
            </h2>
            <p className="mt-1.5 text-lg opacity-90">{others}</p>
          </div>
          <div className="w-full md:ml-auto md:w-auto">
            <ListenButton text={spoken} onDark />
          </div>
        </section>
      )}

      {animals.length === 0 && (
        <div className="card grid justify-items-center gap-4 p-8 text-center">
          <AnimalPhoto species="ovin" status="ok" size={96} name="" />
          <h2 className="font-display text-2xl font-bold">{t('home.empty')}</h2>
          <ButtonLink to="/eleveur/betes/nouvelle" variant="ok" size="xl">
            <Plus aria-hidden />
            {t('home.addFirst')}
          </ButtonLink>
        </div>
      )}

      {todo.length > 0 && (
        <>
          <h2 className="section-title">{t('home.todo')}</h2>
          <div className="grid gap-3.5">
            {todo.map(({ a, title, detail, action }) => (
              <div
                key={a.id}
                className="grid grid-cols-[auto_1fr] items-center gap-4 rounded-lg border-2 border-alert-line bg-surface p-4 md:grid-cols-[auto_1fr_auto]"
              >
                <Link to={`/eleveur/betes/${a.id}`} aria-label={a.name}>
                  <AnimalPhoto
                    species={a.species}
                    status={a.status}
                    size={84}
                    name={a.name}
                    photoUrl={a.photoUrl}
                    collar={a.collar?.serial}
                    stolen={a.lifeStatus === 'stolen'}
                  />
                </Link>
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="mt-0.5 text-ink-2">{detail}</p>
                </div>
                <div className="col-span-2 flex md:col-span-1">
                  {action === 'callVet' ? (
                    <ButtonLink to={`/eleveur/veterinaire?bete=${a.id}`} variant="ok" size="xl" className="flex-1">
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
              </div>
            ))}
          </div>
        </>
      )}

      {animals.length > 0 && (
        <>
          <h2 className="section-title">{t('home.herd')}</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Tile
              to="/eleveur/betes?etat=ok"
              icon={CircleCheck}
              tone="bg-ok-soft text-ok"
              value={String(ok)}
              label={t('home.goodCount')}
            />
            <Tile
              to="/eleveur/betes?etat=watch"
              icon={CircleAlert}
              tone="bg-watch-soft text-watch"
              value={String(watch)}
              label={t('home.watchCount')}
            />
            <Tile
              to="/eleveur/payer"
              icon={CalendarCheck}
              tone="bg-gold-soft text-gold"
              value={days === null ? '—' : t('home.paidDays', { count: days })}
              label={days === null ? t('home.noSubscription') : t('home.paid')}
            />
          </div>

          <h2 className="section-title">
            {t('home.myAnimals')}
            <Link
              to="/eleveur/betes"
              className={buttonClass({ size: 'sm', className: 'ml-auto font-sans' })}
            >
              {t('home.seeAll')}
              <ChevronRight aria-hidden />
            </Link>
          </h2>
          <div className="card px-4 py-3.5">
            <div className="flex gap-[18px] overflow-x-auto px-1 pt-2 pb-3.5">
              {sorted.map((a) => (
                <Link
                  key={a.id}
                  to={`/eleveur/betes/${a.id}`}
                  className="grid min-w-24 justify-items-center gap-2 text-center leading-tight font-bold"
                >
                  <AnimalPhoto
                    species={a.species}
                    status={a.status}
                    size={80}
                    name={a.name}
                    photoUrl={a.photoUrl}
                    collar={a.collar?.serial}
                    stolen={a.lifeStatus === 'stolen'}
                  />
                  <span>{a.name}</span>
                </Link>
              ))}
            </div>
          </div>
        </>
      )}
    </FarmerPage>
  );
}
