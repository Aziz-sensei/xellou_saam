import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  BatteryFull,
  BatteryLow,
  ChevronRight,
  PawPrint,
  Radio,
  Scissors,
  Siren,
  Users,
  Wallet,
  WifiOff,
  CircleCheck,
  type LucideIcon,
} from 'lucide-react';
import { formatFcfa } from '@xellou/shared';
import { AdminHeader, Pill } from '../../components/AdminUi';
import { buttonClass } from '../../components/Button';
import { LineChart } from '../../components/Chart';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useApi } from '../../lib/useApi';
import { useLiveReload } from '../../lib/realtime';
import { useSettings } from '../../lib/settings';
import { timeAgo } from '../../lib/fleet';
import type { AlertCounts, AlertItem } from '../../lib/alerts';
import { AlertIcon, SeverityPill } from './AlertsPage';

interface Dashboard {
  urgent: AlertItem[];
  alerts: AlertCounts;
  breeders: { total: number; newThisMonth: number };
  farms: number;
  animals: { total: number; tracked: number };
  collars: { worn: number; online: number; offline: number; lowBattery: number; tamper: number; goodBattery: number };
  regions: { region: string; animals: number }[];
  subscriptions: { active: number; overdue: number; degraded: number; suspended: number };
  revenue: { monthFcfa: number; prevMonthFcfa: number };
  equipped: { month: string; animals: number }[];
}

const nf = new Intl.NumberFormat('fr-FR');
const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

function Kpi({ icon: Icon, tone, value, label, sub }: { icon: LucideIcon; tone: string; value: string; label: string; sub: string }) {
  return (
    <div className="card flex items-center gap-4 p-4">
      <span className={`grid size-12 flex-none place-items-center rounded-2xl ${tone}`}>
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <b className="block font-display text-[30px] leading-none font-semibold">{value}</b>
        <span className="block text-[15px] font-bold">{label}</span>
        <span className="block truncate text-sm text-muted">{sub}</span>
      </div>
    </div>
  );
}

/** Barres horizontales étiquetées (une seule couleur : la longueur porte la valeur). */
function Bars({ rows, color = 'bg-emerald' }: { rows: { key: string; label: React.ReactNode; v: number }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-[15px]">
          <span className="truncate">{r.label}</span>
          <span className="h-2.5 rounded-full bg-line-2">
            <span className={`block h-full rounded-full ${color}`} style={{ width: `${(r.v / max) * 100}%` }} />
          </span>
          <b className="min-w-10 text-right tabular-nums">{nf.format(r.v)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Tableau de bord de l'équipe (A1, maquette retenue) : urgences d'abord, puis indicateurs et tendances. */
export function DashboardPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const { data: d, error, loading, reload } = useApi<Dashboard>('/admin/dashboard');
  useLiveReload(['alert', 'reconnect'], reload, 1500);

  if (loading && !d) return <Skeleton rows={6} />;
  if (!d) return <LoadError error={error} onRetry={reload} />;

  const pctOnline = d.collars.worn ? Math.round((d.collars.online / d.collars.worn) * 100) : 0;
  const subsTotal = Object.values(d.subscriptions).reduce((a, b) => a + b, 0);
  const upToDate = subsTotal ? Math.round((d.subscriptions.active / subsTotal) * 100) : 0;
  const revDelta = d.revenue.prevMonthFcfa
    ? Math.round(((d.revenue.monthFcfa - d.revenue.prevMonthFcfa) / d.revenue.prevMonthFcfa) * 1000) / 10
    : null;
  const points = d.equipped.map((e) => ({ t: Date.parse(`${e.month}-01T00:00:00Z`), v: e.animals }));
  const from = points[0]?.t ?? 0;
  const to = points.at(-1)?.t ?? 1;
  const last = d.equipped.at(-1)?.animals ?? 0;

  return (
    <>
      <AdminHeader title={t('admin.dashboard')} />

      <section className={`card mb-4 p-5 ${d.urgent.length ? 'border-2 border-alert-line' : ''}`} aria-labelledby="urgent-title">
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <span className={`grid size-10 place-items-center rounded-xl ${d.urgent.length ? 'bg-alert-soft text-alert' : 'bg-ok-soft text-ok'}`}>
            {d.urgent.length ? <Siren className="size-5" aria-hidden /> : <CircleCheck className="size-5" aria-hidden />}
          </span>
          <h2 id="urgent-title" className="text-lg font-bold">
            {d.urgent.length
              ? t('adm.dash.urgent', { count: d.alerts.open.critical + d.alerts.open.high })
              : t('adm.dash.noUrgent')}
          </h2>
          <Link to="/admin/alertes" className={buttonClass({ size: 'sm', className: 'ml-auto' })}>
            {t('adm.dash.openAlerts')}
            <ChevronRight aria-hidden />
          </Link>
        </div>
        <ul>
          {d.urgent.map((a) => (
            <li key={a.id} className="border-b border-line last:border-b-0">
              <Link to={`/admin/alertes?id=${a.id}`} className="flex items-center gap-3 py-3 hover:bg-line-2/60">
                <AlertIcon type={a.type} severity={a.severity} />
                <span className="min-w-0 flex-1">
                  <b className="block text-[15.5px]">{t(`adm.alerts.type.${a.type}`)}</b>
                  <span className="block truncate text-sm text-ink-2">
                    {[a.animal?.name, a.farm.name, a.farm.region].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <SeverityPill severity={a.severity} />
                <span className="w-20 text-right text-sm whitespace-nowrap text-muted">{timeAgo(t, a.raisedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={Users}
          tone="bg-ok-soft text-ok"
          value={nf.format(d.breeders.total)}
          label={t('adm.dash.breeders')}
          sub={t('adm.dash.newThisMonth', { count: d.breeders.newThisMonth })}
        />
        <Kpi
          icon={PawPrint}
          tone="bg-ok-soft text-ok"
          value={nf.format(d.animals.tracked)}
          label={t('adm.dash.tracked')}
          sub={t('adm.dash.farms', { count: d.farms, total: d.animals.total })}
        />
        <Kpi
          icon={Radio}
          tone="bg-info-soft text-info"
          value={`${pctOnline} %`}
          label={t('adm.dash.online')}
          sub={t('adm.dash.offline', { count: d.collars.offline })}
        />
        <Kpi
          icon={Wallet}
          tone="bg-gold-soft text-[#8A6216]"
          value={formatFcfa(d.revenue.monthFcfa)}
          label={t('adm.dash.revenue')}
          sub={revDelta === null ? t('adm.dash.revenueSoon') : t('adm.dash.revenueDelta', { pct: `${revDelta > 0 ? '+' : ''}${String(revDelta).replace('.', ',')}` })}
        />
      </div>

      <div className="mb-4 grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="card p-5">
          <h2 className="mb-3 text-[16px] font-bold">
            {t('adm.dash.equipped')} <span className="font-normal text-muted">· {t('adm.dash.last12')}</span>
          </h2>
          <LineChart
            points={points}
            from={from}
            to={to}
            height={220}
            domain={[0, Math.max(10, last)]}
            format={(v) => nf.format(Math.round(v))}
            timeLabel={(ms) => MONTHS[new Date(ms).getUTCMonth()]!}
            maxGapMs={40 * 86_400_000}
            label={t('adm.dash.equippedLabel', { count: last })}
          />
        </section>
        <section className="card p-5">
          <h2 className="mb-1 text-[16px] font-bold">{t('adm.dash.subscriptions')}</h2>
          <p className="mb-4 text-sm text-muted">
            {subsTotal ? t('adm.dash.upToDate', { pct: upToDate }) : t('adm.dash.subscriptionsSoon')}
          </p>
          <ul className="grid gap-2.5">
            {(
              [
                ['active', 'ok'],
                ['overdue', 'info'],
                ['degraded', 'watch'],
                ['suspended', 'alert'],
              ] as const
            ).map(([k, tone]) => (
              <li key={k} className="flex items-center gap-3">
                <Pill tone={tone}>{t(`adm.dash.sub.${k}`, { degraded: settings.degradedAfterDaysPastDue, suspended: settings.suspendedAfterDaysPastDue })}</Pill>
                <b className="ml-auto tabular-nums">{nf.format(d.subscriptions[k])}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 text-[16px] font-bold">{t('adm.dash.regions')}</h2>
          {d.regions.length ? (
            <Bars rows={d.regions.map((r) => ({ key: r.region, label: r.region, v: r.animals }))} />
          ) : (
            <p className="text-muted">—</p>
          )}
        </section>
        <section className="card p-5">
          <div className="mb-2 flex items-center">
            <h2 className="text-[16px] font-bold">{t('adm.dash.collars')}</h2>
            <Link to="/admin/colliers" className={buttonClass({ size: 'sm', className: 'ml-auto' })}>
              {t('adm.dash.see')}
              <ChevronRight aria-hidden />
            </Link>
          </div>
          <ul>
            {(
              [
                [BatteryFull, 'bg-ok-soft text-ok', 'goodBattery', d.collars.goodBattery, '/admin/colliers'],
                [BatteryLow, 'bg-watch-soft text-watch', 'lowBattery', d.collars.lowBattery, '/admin/colliers?probleme=low_battery'],
                [WifiOff, 'bg-off-soft text-off', 'noSignal', d.collars.offline, '/admin/colliers?probleme=offline'],
                [Scissors, 'bg-alert-soft text-alert', 'tamper', d.collars.tamper, '/admin/alertes?gravite=critical'],
              ] as const
            ).map(([Icon, tone, key, v, to]) => (
              <li key={key} className="border-b border-line last:border-b-0">
                <Link to={to} className="flex items-center gap-3 py-3">
                  <span className={`grid size-10 place-items-center rounded-xl ${tone}`}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-bold">{t(`adm.dash.collar.${key}`)}</span>
                  <b className="ml-auto font-display text-2xl font-semibold tabular-nums">{nf.format(v)}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
