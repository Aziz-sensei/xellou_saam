import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  BatteryFull,
  BatteryLow,
  ChevronRight,
  Scissors,
  WifiOff,
  CircleCheck,
} from 'lucide-react';
import { formatFcfa } from '@xellou/shared';
import { Pill } from '../../components/AdminUi';
import { buttonClass } from '../../components/Button';
import { LineChart } from '../../components/Chart';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useApi } from '../../lib/useApi';
import { useLiveReload } from '../../lib/realtime';
import { useSettings } from '../../lib/settings';
import { timeAgo } from '../../lib/fleet';
import type { AlertCounts, AlertItem } from '../../lib/alerts';
import { AlertIcon, SeverityPill } from './AlertsPage';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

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

/** Un chiffre de la bande d'indicateurs : valeur, libellé, précision. Pas de boîte, pas d'icône. */
function Fact({ value, label, sub, to }: { value: string; label: string; sub: string; to?: string }) {
  const body = (
    <>
      <b className="block font-display text-3xl leading-none font-bold">{value}</b>
      <span className="mt-1 block text-sm font-bold">{label}</span>
      <span className="block text-sm text-muted">{sub}</span>
    </>
  );
  const cls = 'block py-4 lg:border-r lg:border-line lg:pr-6 lg:pl-6 lg:first:pl-0 lg:last:border-r-0';
  return to ? (
    <Link to={to} className={`${cls} hover:bg-line-2/60`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Barres horizontales étiquetées (une seule couleur : la longueur porte la valeur). */
function Bars({ rows, color = 'bg-forest' }: { rows: { key: string; label: React.ReactNode; v: number }[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate">{r.label}</span>
          <span className="h-2.5 rounded-sm bg-line-2">
            <span className={`block h-full rounded-sm ${color}`} style={{ width: `${(r.v / max) * 100}%` }} />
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
  useDocumentTitle(t('admin.dashboard'));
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
      <h1 className="sr-only">{t('admin.dashboard')}</h1>

      <section className="mb-8" aria-labelledby="urgent-title">
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <h2 id="urgent-title" className={`flex items-center gap-3 font-display text-3xl font-bold ${d.urgent.length ? '' : 'text-ok'}`}>
            {!d.urgent.length && <CircleCheck className="size-8" aria-hidden />}
            {d.urgent.length
              ? t('adm.dash.urgent', { count: d.alerts.open.critical + d.alerts.open.high })
              : t('adm.dash.noUrgent')}
          </h2>
          <Link to="/admin/alertes" className={buttonClass({ size: 'sm', className: 'ml-auto' })}>
            {t('adm.dash.openAlerts')}
            <ChevronRight aria-hidden />
          </Link>
        </div>
        {d.urgent.length > 0 && (
          <ul className="border-t-2 border-ink bg-surface">
            {d.urgent.map((a) => (
              <li key={a.id} className="border-b border-line">
                <Link
                  to={`/admin/alertes?id=${a.id}`}
                  className="flex items-center gap-3 py-3 pr-3 pl-3 shadow-[inset_3px_0_0_var(--color-alert)] hover:bg-line-2/60"
                >
                  <AlertIcon type={a.type} severity={a.severity} />
                  <span className="min-w-0 flex-1">
                    <b className="block">{t(`adm.alerts.type.${a.type}`)}</b>
                    <span className="block truncate text-sm text-ink-2">
                      {[a.animal?.name, a.farm.name, a.farm.region].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="hidden sm:inline">
                    <SeverityPill severity={a.severity} />
                  </span>
                  <span className="w-20 text-right text-sm whitespace-nowrap text-muted tabular-nums">{timeAgo(t, a.raisedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mb-10 grid grid-cols-2 gap-x-4 border-y border-line lg:grid-cols-4">
        <Fact
          to="/admin/eleveurs"
          value={nf.format(d.breeders.total)}
          label={t('adm.dash.breeders')}
          sub={t('adm.dash.newThisMonth', { count: d.breeders.newThisMonth })}
        />
        <Fact
          to="/admin/animaux"
          value={nf.format(d.animals.tracked)}
          label={t('adm.dash.tracked')}
          sub={t('adm.dash.farms', { count: d.farms, total: d.animals.total })}
        />
        <Fact
          to="/admin/colliers"
          value={`${pctOnline} %`}
          label={t('adm.dash.online')}
          sub={t('adm.dash.offline', { count: d.collars.offline })}
        />
        <Fact
          value={formatFcfa(d.revenue.monthFcfa)}
          label={t('adm.dash.revenue')}
          sub={revDelta === null ? t('adm.dash.revenueSoon') : t('adm.dash.revenueDelta', { pct: `${revDelta > 0 ? '+' : ''}${String(revDelta).replace('.', ',')}` })}
        />
      </div>

      <div className="mb-10 grid items-start gap-x-10 gap-y-10 lg:grid-cols-[1.6fr_1fr]">
        <section className="border-t-2 border-ink pt-3">
          <h2 className="mb-3 font-display text-xl font-bold tracking-[0.04em] uppercase">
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
        <section className="border-t-2 border-ink pt-3">
          <h2 className="mb-1 font-display text-xl font-bold tracking-[0.04em] uppercase">{t('adm.dash.subscriptions')}</h2>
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

      <div className="grid items-start gap-x-10 gap-y-10 lg:grid-cols-2">
        <section className="border-t-2 border-ink pt-3">
          <h2 className="mb-4 font-display text-xl font-bold tracking-[0.04em] uppercase">{t('adm.dash.regions')}</h2>
          {d.regions.length ? (
            <Bars rows={d.regions.map((r) => ({ key: r.region, label: r.region, v: r.animals }))} />
          ) : (
            <p className="text-muted">—</p>
          )}
        </section>
        <section className="border-t-2 border-ink pt-3">
          <div className="mb-2 flex items-center">
            <h2 className="font-display text-xl font-bold tracking-[0.04em] uppercase">{t('adm.dash.collars')}</h2>
            <Link to="/admin/colliers" className={buttonClass({ size: 'sm', className: 'ml-auto' })}>
              {t('adm.dash.see')}
              <ChevronRight aria-hidden />
            </Link>
          </div>
          <ul>
            {(
              [
                [BatteryFull, 'text-ok', 'goodBattery', d.collars.goodBattery, '/admin/colliers'],
                [BatteryLow, 'text-watch', 'lowBattery', d.collars.lowBattery, '/admin/colliers?probleme=low_battery'],
                [WifiOff, 'text-off', 'noSignal', d.collars.offline, '/admin/colliers?probleme=offline'],
                [Scissors, 'text-alert', 'tamper', d.collars.tamper, '/admin/alertes?gravite=critical'],
              ] as const
            ).map(([Icon, tone, key, v, to]) => (
              <li key={key} className="border-b border-line last:border-b-0">
                <Link to={to} className="flex min-h-12 items-center gap-3 py-2 hover:bg-line-2/60">
                  <Icon className={`size-6 ${tone}`} aria-hidden />
                  <span className="font-bold">{t(`adm.dash.collar.${key}`)}</span>
                  <b className="ml-auto font-display text-2xl font-bold tabular-nums">{nf.format(v)}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
