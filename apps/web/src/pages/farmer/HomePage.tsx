import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  MapPin,
  Phone,
  Siren,
  type LucideIcon,
} from 'lucide-react';
import { daysRemaining, type AnimalStatus } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { ButtonLink, buttonClass } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { demoHerd, demoPaidUntil } from '../../mocks/demo';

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
      <span className={`grid size-[60px] flex-none place-items-center rounded-[18px] ${tone}`}>
        <Icon className="size-8" aria-hidden />
      </span>
      <div>
        <b className="block font-display text-[34px] leading-none font-semibold">{value}</b>
        <span className="text-[17px] font-bold text-ink-2">{label}</span>
      </div>
    </Link>
  );
}

export function HomePage() {
  const { t } = useTranslation();
  const urgent = demoHerd.filter((a) => a.status === 'alert');
  const ok = demoHerd.filter((a) => a.status === 'ok').length;
  const watch = demoHerd.filter((a) => a.status === 'watch' || a.status === 'off').length;
  const days = Math.max(0, daysRemaining(demoPaidUntil, new Date()));
  const sorted = [...demoHerd].sort((a, b) => ORDER[a.status] - ORDER[b.status]);

  const headline = urgent.length ? t('home.needYou', { count: urgent.length }) : t('home.allGood');
  const others = t('home.others', { ok, watch });
  const spoken = [headline, ...urgent.map((a) => a.issue?.title ?? ''), others].join('. ');

  return (
    <FarmerPage title={t('nav.home')}>
      <section
        className={`flex flex-wrap items-center gap-5 rounded-3xl p-5 text-white md:p-[26px] ${
          urgent.length
            ? 'bg-[linear-gradient(120deg,#8E1C13,#B42318)]'
            : 'bg-[linear-gradient(120deg,#0E3B2E,#1C6A4E)]'
        }`}
      >
        <span className="grid size-[60px] flex-none place-items-center rounded-[22px] bg-white/15 md:size-[76px]">
          {urgent.length ? (
            <Siren className="size-10" aria-hidden />
          ) : (
            <CircleCheck className="size-10" aria-hidden />
          )}
        </span>
        <div>
          <h2 className="font-display text-2xl leading-tight font-semibold md:text-[30px]">
            {headline}
          </h2>
          <p className="mt-1.5 text-lg opacity-90">{others}</p>
        </div>
        <div className="w-full md:ml-auto md:w-auto">
          <ListenButton text={spoken} onDark />
        </div>
      </section>

      {urgent.length > 0 && (
        <>
          <h2 className="section-title">{t('home.todo')}</h2>
          <div className="grid gap-3.5">
            {urgent.map((a) => (
              <div
                key={a.id}
                className="grid grid-cols-[auto_1fr] items-center gap-4 rounded-[20px] border-2 border-alert-line bg-surface p-4 shadow-[var(--shadow-card)] md:grid-cols-[auto_1fr_auto]"
              >
                <AnimalPhoto species={a.species} status={a.status} size={84} name={a.name} />
                <div>
                  <h3 className="text-[21px] font-bold">{a.issue?.title}</h3>
                  <p className="mt-0.5 text-ink-2">{a.issue?.detail}</p>
                </div>
                <div className="col-span-2 flex md:col-span-1">
                  {a.issue?.action === 'callVet' ? (
                    <ButtonLink to="/eleveur/veterinaire" variant="ok" size="xl" className="flex-1">
                      <Phone aria-hidden />
                      Appeler le vétérinaire
                    </ButtonLink>
                  ) : (
                    <ButtonLink to="/eleveur/carte" variant="danger" size="xl" className="flex-1">
                      <MapPin aria-hidden />
                      Voir où il est
                    </ButtonLink>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title">{t('home.herd')}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <Tile
          to="/eleveur/betes"
          icon={CircleCheck}
          tone="bg-ok-soft text-ok"
          value={String(ok)}
          label={t('home.goodCount')}
        />
        <Tile
          to="/eleveur/betes"
          icon={CircleAlert}
          tone="bg-watch-soft text-watch"
          value={String(watch)}
          label={t('home.watchCount')}
        />
        <Tile
          to="/eleveur/payer"
          icon={CalendarCheck}
          tone="bg-gold-soft text-[#8A6216]"
          value={t('home.paidDays', { count: days })}
          label={t('home.paid')}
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
              to="/eleveur/betes"
              className="grid min-w-24 justify-items-center gap-2 text-center leading-tight font-bold"
            >
              <AnimalPhoto species={a.species} status={a.status} size={80} name={a.name} />
              <span>{a.name}</span>
            </Link>
          ))}
        </div>
      </div>
    </FarmerPage>
  );
}
