import { type ReactNode, useCallback, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  Headset,
  House,
  Languages,
  LogOut,
  Map,
  PawPrint,
  Stethoscope,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { LANGUAGES } from '@xellou/shared';
import { Logo } from '../components/Logo';
import { buttonClass } from '../components/Button';
import { ListenButton } from '../components/ListenButton';
import { useAuth } from '../auth/AuthProvider';
import { HerdProvider, useHerd } from '../farmer/HerdContext';
import { UrgentAlert } from '../components/UrgentAlert';
import { useLive } from '../lib/realtime';
import { beep, type LiveAlert } from '../lib/alerts';
import { useDocumentTitle } from '../lib/useDocumentTitle';

/** Règle KISS n°5 : 5 menus, pas plus, toujours au même endroit. */
const NAV: { to: string; icon: LucideIcon; key: string }[] = [
  { to: '/eleveur', icon: House, key: 'nav.home' },
  { to: '/eleveur/betes', icon: PawPrint, key: 'nav.animals' },
  { to: '/eleveur/carte', icon: Map, key: 'nav.map' },
  { to: '/eleveur/veterinaire', icon: Stethoscope, key: 'nav.vet' },
  { to: '/eleveur/payer', icon: Wallet, key: 'nav.pay' },
];

export function FarmerLayout() {
  return (
    <HerdProvider>
      <FarmerShell />
    </HerdProvider>
  );
}

function FarmerShell() {
  const { t, i18n } = useTranslation();
  const { user, signOut } = useAuth();
  const { farms, hasUrgent: urgent } = useHerd();
  const navigate = useNavigate();
  const farmName = farms[0]?.name ?? user?.farms[0]?.name ?? '';
  const langName = LANGUAGES.find((l) => l.code === i18n.language)?.name ?? 'Français';
  // Alerte critique reçue en direct (vol, santé grave) : écran rouge plein écran, avec un bip.
  const [urgentId, setUrgentId] = useState<string | null>(null);
  useLive('alert', (d) => {
    const ev = d as LiveAlert;
    if (ev.action === 'raised' && ev.alert.severity === 'critical') {
      beep();
      setUrgentId(ev.alert.id);
    }
  });
  const closeUrgent = useCallback(() => setUrgentId(null), []);

  return (
    <div className="min-h-dvh text-base lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-4 py-[22px] lg:flex">
        <div className="flex items-center gap-3 px-1.5 pb-6">
          <Logo size={52} label="" />
          <div>
            <b className="block font-display text-xl leading-none font-bold tracking-[0.06em] uppercase">
              {t('app.name')}
            </b>
            <small className="mt-1 block text-sm text-muted">{farmName}</small>
          </div>
        </div>
        <nav className="grid gap-1.5" aria-label={t('nav.menu')}>
          {NAV.map(({ to, icon: Icon, key }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/eleveur'}
              className={({ isActive }) =>
                `flex min-h-[58px] items-center gap-3.5 rounded-lg px-4 text-lg font-bold ${
                  isActive ? 'bg-nuit text-white' : 'text-ink-2 hover:bg-line-2'
                }`
              }
            >
              <Icon className="size-7" aria-hidden />
              <span>{t(key)}</span>
              {to === '/eleveur' && urgent && (
                <span
                  className="ml-auto size-3 rounded-full bg-alert ring-3 ring-surface"
                  aria-label={t('nav.alerts')}
                />
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto grid gap-2">
          <Link to="/langue" className={buttonClass({ size: 'sm', full: true })}>
            <Languages aria-hidden />
            {langName}
          </Link>
          <a href="tel:+221000000000" className={buttonClass({ size: 'sm', full: true })}>
            <Headset aria-hidden />
            {t('nav.help')}
          </a>
          <button
            type="button"
            className={buttonClass({
              size: 'sm',
              full: true,
              className: 'border-transparent text-muted',
            })}
            onClick={() => void signOut().then(() => navigate('/connexion', { replace: true }))}
          >
            <LogOut aria-hidden />
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <Outlet />
      </div>
      {urgentId && <UrgentAlert key={urgentId} id={urgentId} onClose={closeUrgent} />}

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface px-1 pt-1.5 pb-[calc(8px+env(safe-area-inset-bottom))] lg:hidden"
        aria-label={t('nav.menu')}
      >
        {NAV.map(({ to, icon: Icon, key }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/eleveur'}
            className={({ isActive }) =>
              `relative grid justify-items-center gap-0.5 px-0.5 py-1.5 text-xs font-bold ${
                isActive ? 'text-ink' : 'text-muted hover:text-ink'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    className="absolute inset-x-[20%] -top-[7px] h-[7px] rounded-b-sm border-[1.5px] border-t-0 border-ink bg-tag"
                    aria-hidden
                  />
                )}
                <Icon className="size-7" aria-hidden />
                <span>{t(key)}</span>
                {to === '/eleveur' && urgent && (
                  <span className="absolute top-1 right-[calc(50%-20px)] size-[11px] rounded-full border-2 border-surface bg-alert" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** En-tête + contenu d'une page de l'Espace Éleveur. */
export function FarmerPage({
  title,
  say,
  children,
}: {
  title: string;
  say?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { unread } = useHerd();
  useDocumentTitle(title);
  const initials = (user?.fullName ?? '')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');
  return (
    <>
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-surface px-3.5 py-2.5 md:px-7 md:py-3.5">
        <span className="lg:hidden">
          <Logo size={40} />
        </span>
        <h1 className="min-w-0 truncate font-display text-2xl leading-tight font-bold md:text-3xl">
          {title}
        </h1>
        <div className="ml-auto flex items-center gap-2.5">
          {say && <ListenButton text={say} compact />}
          <Link
            to="/langue"
            className="hidden size-[52px] place-items-center rounded-lg border-2 border-field bg-surface hover:border-ink md:grid"
            aria-label={t('nav.language')}
          >
            <Languages className="size-6" aria-hidden />
          </Link>
          <Link
            to="/eleveur/messages"
            className="relative grid size-[52px] place-items-center rounded-lg border-2 border-field bg-surface hover:border-ink"
            aria-label={unread ? t('messages.bellUnread', { count: unread }) : t('messages.title')}
          >
            <Bell className="size-6" aria-hidden />
            {unread > 0 && (
              <span className="absolute -top-1.5 -right-1.5 grid h-6 min-w-6 place-items-center rounded-full border-2 border-surface bg-alert px-1 text-xs leading-none font-bold text-white">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </Link>
          <Link
            to="/eleveur/compte"
            className="grid size-[52px] place-items-center rounded-lg bg-nuit font-display text-xl font-bold text-white"
            aria-label={t('nav.account')}
          >
            {initials || '?'}
          </Link>
        </div>
      </header>
      <main className="max-w-[1120px] px-3.5 pt-4 pb-28 md:px-7 md:pt-[26px] lg:pb-16">
        {children}
      </main>
    </>
  );
}
