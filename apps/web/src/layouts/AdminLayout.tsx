import { NavLink, Outlet, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  FileChartColumn,
  LayoutDashboard,
  LogOut,
  PawPrint,
  Radio,
  Search,
  Settings,
  Siren,
  Stethoscope,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { useAuth } from '../auth/AuthProvider';

const NAV: { to: string; icon: LucideIcon; key: string }[] = [
  { to: '/admin', icon: LayoutDashboard, key: 'admin.dashboard' },
  { to: '/admin/alertes', icon: Siren, key: 'admin.alerts' },
  { to: '/admin/eleveurs', icon: Users, key: 'admin.breeders' },
  { to: '/admin/animaux', icon: PawPrint, key: 'admin.animals' },
  { to: '/admin/colliers', icon: Radio, key: 'admin.collars' },
  { to: '/admin/veterinaires', icon: Stethoscope, key: 'admin.vets' },
  { to: '/admin/abonnements', icon: Wallet, key: 'admin.subscriptions' },
  { to: '/admin/rapports', icon: FileChartColumn, key: 'admin.reports' },
  { to: '/admin/parametres', icon: Settings, key: 'admin.settings' },
];

export function AdminLayout() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const initials = (user?.fullName ?? '')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');
  const logout = () => void signOut().then(() => navigate('/admin/connexion', { replace: true }));
  return (
    <div className="min-h-dvh text-[15px] lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-3.5 py-[22px] lg:flex">
        <div className="flex items-center gap-3 px-1.5 pb-6">
          <Logo />
          <div>
            <b className="block font-display text-[21px] leading-none font-semibold">
              {t('app.name')}
            </b>
            <small className="mt-1 block text-sm text-muted">{t('app.admin')}</small>
          </div>
        </div>
        <nav className="grid gap-0.5">
          {NAV.map(({ to, icon: Icon, key }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-[11px] px-3 text-[15.5px] font-bold ${
                  isActive ? 'bg-sage text-forest' : 'text-ink-2 hover:bg-line-2'
                }`
              }
            >
              <Icon className="size-5" aria-hidden />
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-2.5 border-t border-line px-1.5 pt-3">
          <span className="grid size-[38px] flex-none place-items-center rounded-full bg-forest text-sm font-bold text-white">
            {initials}
          </span>
          <div className="min-w-0">
            <b className="block truncate text-[15px]">{user?.fullName}</b>
            <div className="text-[13.5px] text-muted">{user ? t(`roles.${user.role}`) : ''}</div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="ml-auto grid size-9 flex-none place-items-center rounded-lg text-muted hover:bg-line-2 hover:text-ink"
            aria-label={t('nav.logout')}
            title={t('nav.logout')}
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur lg:px-[30px]">
          <span className="lg:hidden">
            <Logo size={38} />
          </span>
          <label className="ml-auto hidden h-11 w-[min(320px,36vw)] items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-muted sm:flex">
            <Search className="size-5" aria-hidden />
            <input
              className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
              placeholder={t('admin.search')}
              aria-label={t('admin.search')}
            />
          </label>
          <button
            type="button"
            className="ml-auto grid size-11 place-items-center rounded-xl border-2 border-line bg-surface sm:ml-0"
            aria-label={t('nav.alerts')}
          >
            <Bell className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            onClick={logout}
            className="grid size-11 place-items-center rounded-xl border-2 border-line bg-surface lg:hidden"
            aria-label={t('nav.logout')}
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </header>
        <nav className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 lg:hidden">
          {NAV.map(({ to, key }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold ${isActive ? 'bg-sage text-forest' : 'text-ink-2'}`
              }
            >
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <main className="max-w-[1440px] px-4 pt-[26px] pb-14 lg:px-[30px]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
