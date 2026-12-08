import { type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  BatteryLow,
  Clock,
  Download,
  HeartPulse,
  Printer,
  Radio,
  RotateCcw,
  ShieldAlert,
  Siren,
  Syringe,
  TrendingUp,
  Wallet,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import {
  ALERT_SEVERITIES,
  can,
  DEVICE_STATES,
  formatDate,
  formatFcfa,
  formatTime,
  REPORT_PERIODS,
  type ReportKind,
  type ReportPeriod,
} from '@xellou/shared';
import { AdminHeader, Pill } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { BarChart } from '../../components/Chart';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useAuth } from '../../auth/AuthProvider';
import { useApi } from '../../lib/useApi';
import { errorMessage } from '../../lib/herd';
import { providerName } from '../../lib/billing';
import {
  bucketLabel,
  downloadFile,
  formatDuration,
  type EquipmentReport,
  type FinanceReport,
  type HealthReport,
} from '../../lib/reports';

const TAB_ICON: Record<ReportKind, LucideIcon> = { finance: Wallet, health: HeartPulse, equipment: Radio };
const CSV_NAME: Record<ReportKind, string> = { finance: 'finance', health: 'sante', equipment: 'equipements' };
const SEVERITY_COLOR = {
  critical: 'var(--color-alert)',
  high: 'var(--color-watch)',
  medium: 'var(--color-gold)',
  info: 'var(--color-info)',
} as const;

/** Une étiquette sur n sous les barres, pour rester lisible (30 jours = une tous les 5 jours). */
const labelEvery = (p: ReportPeriod) => (p === '30d' ? 5 : p === '3m' ? 2 : 1);
const pct = (v: number | null) => (v === null ? '—' : `${v} %`);

/** Équipe : rapports finance, santé du cheptel et équipements (écran A9). */
export function ReportsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const kinds = (['finance', 'health', 'equipment'] as const).filter(
    (k) => k !== 'finance' || can(user?.role ?? '', 'reports.finance'),
  );
  const kind = (kinds as readonly string[]).includes(params.get('onglet') ?? '')
    ? (params.get('onglet') as ReportKind)
    : kinds[0]!;
  const period = (REPORT_PERIODS as readonly string[]).includes(params.get('periode') ?? '')
    ? (params.get('periode') as ReportPeriod)
    : '30d';
  const set = (k: string, v: string) =>
    setParams((p) => {
      p.set(k, v);
      return p;
    });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportCsv() {
    setBusy(true);
    setError(null);
    try {
      const day = new Date().toISOString().slice(0, 10);
      await downloadFile(`/reports/${kind}.csv?period=${period}`, `xellou-${CSV_NAME[kind]}-${period}-${day}.csv`);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AdminHeader title={t('admin.reports')}>
        <div role="group" aria-label={t('adm.reports.period')} className="flex rounded-xl border-2 border-line bg-surface p-0.5 print:hidden">
          {REPORT_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              onClick={() => set('periode', p)}
              className={`min-h-10 rounded-lg px-3 text-sm font-bold ${p === period ? 'bg-forest text-white' : 'text-ink-2 hover:text-ink'}`}
            >
              {t(`adm.reports.periods.${p}`)}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => void exportCsv()} disabled={busy} className="print:hidden">
          <Download aria-hidden />
          {t('adm.reports.csv')}
        </Button>
        <Button size="sm" onClick={() => window.print()} className="print:hidden">
          <Printer aria-hidden />
          {t('adm.reports.print')}
        </Button>
      </AdminHeader>

      <div role="tablist" aria-label={t('admin.reports')} className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line print:hidden">
        {kinds.map((k) => {
          const Icon = TAB_ICON[k];
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={k === kind}
              onClick={() => set('onglet', k)}
              className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-[3px] px-4 font-bold whitespace-nowrap ${k === kind ? 'border-emerald text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              <Icon className="size-5" aria-hidden />
              {t(`adm.reports.tab.${k}`)}
            </button>
          );
        })}
      </div>

      {/* En‑tête imprimé seulement : de quoi parle la page une fois sur papier. */}
      <p className="mb-4 hidden text-sm text-ink-2 print:block">
        <b>{t(`adm.reports.tab.${kind}`)}</b> · {t(`adm.reports.periods.${period}`)} ·{' '}
        {t('adm.reports.printedOn', { date: formatDate(new Date()), time: formatTime(new Date()) })}
      </p>

      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {kind === 'finance' && <FinanceTab period={period} />}
      {kind === 'health' && <HealthTab period={period} />}
      {kind === 'equipment' && <EquipmentTab period={period} />}
    </>
  );
}

// ───────────── Éléments communs ─────────────

/** Un chiffre de la bande d'indicateurs (l'icône n'est plus dessinée : le libellé suffit). */
function Kpi({ label, value, hint }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone: string }) {
  return (
    <div className="min-w-0 py-4 xl:border-r xl:border-line xl:px-5 xl:first:pl-0 xl:last:border-r-0">
      <b className="block font-display text-3xl leading-none tabular-nums">{value}</b>
      <div className="mt-1 text-sm font-bold">{label}</div>
      {hint && <div className="text-sm text-muted">{hint}</div>}
    </div>
  );
}

function Kpis({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 border-y border-line xl:grid-cols-4">{children}</div>;
}

function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`break-inside-avoid border-t-2 border-ink pt-3 ${className}`}>
      <h2 className="mb-3 font-display text-xl font-bold tracking-[0.04em] uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** Barres horizontales : nom écrit, longueur, valeur écrite (jamais la couleur seule). */
function HBars({ rows, format = String }: { rows: { key: string; label: string; value: number; color?: string; hint?: string }[]; format?: (v: number) => string }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="m-0 text-ink-2">{t('adm.reports.nothing')}</p>;
  return (
    <ul className="m-0 grid list-none gap-2.5 p-0">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,14rem)_minmax(3rem,1fr)_auto] items-center gap-3 text-sm">
          <span className="min-w-0">
            <span className="block truncate" title={r.label}>
              {r.label}
            </span>
            {r.hint && <span className="block text-xs text-muted">{r.hint}</span>}
          </span>
          <span className="h-2.5 rounded-sm bg-line-2" aria-hidden>
            <span
              className="block h-full rounded-sm"
              style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? 'var(--color-emerald)', minWidth: r.value ? 4 : 0 }}
            />
          </span>
          <span className="text-right font-bold tabular-nums">
            {format(r.value)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Table({ head, children, minWidth = 760 }: { head: { label: string; right?: boolean }[]; children: ReactNode; minWidth?: number }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm" style={{ minWidth }}>
        <thead className="border-b border-line text-xs text-muted uppercase">
          <tr>
            {head.map((h) => (
              <th key={h.label} className={`px-4 py-3 font-bold ${h.right ? 'text-right' : ''}`}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const td = 'px-4 py-2.5';
const tr = 'border-b border-line-2 last:border-0';

function Shown({ shown, total }: { shown: number; total: number }) {
  const { t } = useTranslation();
  if (total <= shown) return null;
  return <p className="mt-2 text-sm text-muted">{t('adm.reports.shown', { shown, total })}</p>;
}

function useReport<T>(kind: ReportKind, period: ReportPeriod) {
  return useApi<T>(`/reports/${kind}?period=${period}`);
}

function Loading({ r }: { r: { loading: boolean; error?: unknown; reload: () => void } }) {
  return r.loading ? <Skeleton rows={6} /> : <LoadError error={r.error} onRetry={r.reload} />;
}

const dateTime = (iso: string) => `${formatDate(new Date(iso))} ${formatTime(new Date(iso))}`;

// ───────────── Finance ─────────────

function FinanceTab({ period }: { period: ReportPeriod }) {
  const { t } = useTranslation();
  const r = useReport<FinanceReport>('finance', period);
  if (!r.data) return <Loading r={r} />;
  const { kpis, series, byProvider } = r.data;
  const every = labelEvery(period);
  const bars = series.map((b, i) => ({
    key: b.key,
    label: i % every === 0 || i === series.length - 1 ? bucketLabel(b.key) : '',
    v: b.wave + b.orange_money,
    tip: `${t(`adm.reports.bucket.${period}`, { label: bucketLabel(b.key) })} · Wave ${formatFcfa(b.wave)} · Orange Money ${formatFcfa(b.orange_money)}`,
  }));
  const STATUS_TONE = { confirmed: 'ok', pending: 'info', failed: 'alert', refunded: 'watch' } as const;
  return (
    <>
      <Kpis>
        <Kpi icon={Wallet} tone="bg-ok-soft text-ok" label={t('adm.reports.fin.collected')} value={formatFcfa(kpis.collectedFcfa)} hint={[t('adm.reports.fin.payments', { count: kpis.confirmedCount }), kpis.transferFeesFcfa ? t('adm.reports.fin.transferFees', { amount: formatFcfa(kpis.transferFeesFcfa) }) : ''].filter(Boolean).join(' · ')} />
        <Kpi icon={RotateCcw} tone="bg-watch-soft text-watch" label={t('adm.reports.fin.refunded')} value={formatFcfa(kpis.refundedFcfa)} hint={t('adm.reports.fin.net', { amount: formatFcfa(kpis.netFcfa) })} />
        <Kpi icon={TrendingUp} tone="bg-sage text-forest" label={t('adm.reports.fin.mrr')} value={formatFcfa(kpis.mrrFcfa)} hint={t('adm.reports.fin.mrrHint')} />
        <Kpi icon={ShieldAlert} tone="bg-info-soft text-info" label={t('adm.reports.fin.success')} value={pct(kpis.successRatePct)} hint={t('adm.reports.fin.failed', { count: kpis.failedCount })} />
      </Kpis>

      <div className="mt-8 grid gap-x-10 gap-y-8 xl:grid-cols-[2fr_1fr]">
        <Panel title={t(`adm.reports.fin.chart.${period}`)}>
          <BarChart bars={bars} format={(v) => (v >= 1000 ? `${Math.round(v / 1000)} k` : String(v))} label={t(`adm.reports.fin.chart.${period}`)} height={220} />
        </Panel>
        <Panel title={t('adm.reports.fin.byProvider')}>
          <HBars
            format={formatFcfa}
            rows={(['wave', 'orange_money'] as const).map((p) => ({
              key: p,
              label: providerName(p),
              value: byProvider[p].fcfa,
              color: p === 'wave' ? 'var(--color-wave)' : 'var(--color-om)',
              hint: t('adm.reports.fin.payments', { count: byProvider[p].count }),
            }))}
          />
          <h3 className="mt-5 mb-2 font-bold">{t('adm.reports.fin.subs')}</h3>
          <HBars
            rows={(['active', 'overdue', 'degraded', 'suspended'] as const).map((s) => ({
              key: s,
              label: t(`adm.subs.state.${s}`),
              value: kpis.subscriptions[s],
              color: { active: 'var(--color-ok)', overdue: 'var(--color-info)', degraded: 'var(--color-watch)', suspended: 'var(--color-alert)' }[s],
            }))}
          />
        </Panel>
      </div>

      <h2 className="section-title">{t('adm.reports.fin.table')}</h2>
      {r.data.payments.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.reports.nothing')}</p>
      ) : (
        <Table
          head={[
            { label: t('adm.reports.col.date') },
            { label: t('adm.reports.col.farm') },
            { label: t('adm.reports.col.provider') },
            { label: t('adm.reports.col.amount'), right: true },
            { label: t('adm.reports.col.status') },
          ]}
        >
          {r.data.payments.map((p) => (
            <tr key={p.id} className={tr}>
              <td className={`${td} tabular-nums`}>{dateTime(p.confirmedAt ?? p.createdAt)}</td>
              <td className={td}>
                <b>{p.farmName ?? '—'}</b>
                {p.ownerName && <div className="text-muted">{p.ownerName}</div>}
              </td>
              <td className={td}>
                {providerName(p.provider)}
                <div className="text-muted">{t(`adm.reports.object.${p.transferId ? 'transfer' : 'subscription'}`)}</div>
              </td>
              <td className={`${td} text-right font-bold tabular-nums`}>{formatFcfa(p.amountFcfa)}</td>
              <td className={td}>
                <Pill tone={STATUS_TONE[p.status]}>{t(`adm.reports.payStatus.${p.status}`)}</Pill>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Shown shown={r.data.payments.length} total={r.data.totalPayments} />
    </>
  );
}

// ───────────── Santé du cheptel ─────────────

function HealthTab({ period }: { period: ReportPeriod }) {
  const { t } = useTranslation();
  const r = useReport<HealthReport>('health', period);
  if (!r.data) return <Loading r={r} />;
  const { kpis, series, byType, bySeverity, resolutionMinBySeverity } = r.data;
  const every = labelEvery(period);
  const bars = series.map((b, i) => {
    const total = ALERT_SEVERITIES.reduce((s, k) => s + b[k], 0);
    return {
      key: b.key,
      label: i % every === 0 || i === series.length - 1 ? bucketLabel(b.key) : '',
      v: total,
      tip: `${t(`adm.reports.bucket.${period}`, { label: bucketLabel(b.key) })} · ${t('adm.reports.health.ofWhichCritical', { count: b.critical })}`,
    };
  });
  const STATUS_TONE = { new: 'alert', in_progress: 'watch', resolved: 'ok', false_alarm: 'off' } as const;
  return (
    <>
      <Kpis>
        <Kpi icon={Siren} tone="bg-alert-soft text-alert" label={t('adm.reports.health.alerts')} value={kpis.alerts} hint={t('adm.reports.health.critical', { count: kpis.critical })} />
        <Kpi icon={Clock} tone="bg-info-soft text-info" label={t('adm.reports.health.median')} value={formatDuration(kpis.medianResolutionMin)} hint={t('adm.reports.health.falseAlarms', { pct: pct(kpis.falseAlarmPct) })} />
        <Kpi icon={ShieldAlert} tone="bg-watch-soft text-watch" label={t('adm.reports.health.stolen')} value={kpis.stolen} hint={t('adm.reports.health.herd', { count: kpis.herd })} />
        <Kpi icon={Syringe} tone="bg-gold-soft text-gold" label={t('adm.reports.health.overdueCare')} value={kpis.overdueCare} hint={t('adm.reports.health.overdueCareHint')} />
      </Kpis>

      <div className="mt-8 grid gap-x-10 gap-y-8 xl:grid-cols-[2fr_1fr]">
        <Panel title={t(`adm.reports.health.chart.${period}`)}>
          <BarChart bars={bars} color="var(--color-forest)" format={String} label={t(`adm.reports.health.chart.${period}`)} height={220} />
        </Panel>
        <Panel title={t('adm.reports.health.bySeverity')}>
          <HBars
            rows={ALERT_SEVERITIES.map((s) => ({
              key: s,
              label: t(`severity.${s}`),
              value: bySeverity[s],
              color: SEVERITY_COLOR[s],
              hint: resolutionMinBySeverity[s] === null ? undefined : t('adm.reports.health.closedIn', { delay: formatDuration(resolutionMinBySeverity[s]) }),
            }))}
          />
          <p className="mt-3 mb-0 text-xs text-muted">{t('adm.reports.health.severityHint')}</p>
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title={t('adm.reports.health.byType')}>
          <HBars
            rows={Object.entries(byType)
              .filter(([, n]) => n > 0)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => ({ key: k, label: t(`adm.alerts.type.${k}`), value: n }))}
          />
        </Panel>
      </div>

      <h2 className="section-title">{t('adm.reports.health.table')}</h2>
      {r.data.alerts.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.reports.nothing')}</p>
      ) : (
        <Table
          head={[
            { label: t('adm.reports.col.date') },
            { label: t('adm.reports.col.alert') },
            { label: t('adm.reports.col.animal') },
            { label: t('adm.reports.col.status') },
            { label: t('adm.reports.col.delay'), right: true },
          ]}
        >
          {r.data.alerts.map((a) => (
            <tr key={a.id} className={tr}>
              <td className={`${td} tabular-nums`}>{dateTime(a.raisedAt)}</td>
              <td className={td}>
                <b>{t(`adm.alerts.type.${a.type}`)}</b>
                <div className="text-muted">{t(`severity.${a.severity}`)}</div>
              </td>
              <td className={td}>
                {a.animalName ?? '—'}
                <div className="text-muted">{a.farmName}</div>
              </td>
              <td className={td}>
                <Pill tone={STATUS_TONE[a.status]}>{t(`adm.alerts.status.${a.status}`)}</Pill>
              </td>
              <td className={`${td} text-right tabular-nums`}>{formatDuration(a.resolutionMin)}</td>
            </tr>
          ))}
        </Table>
      )}
      <Shown shown={r.data.alerts.length} total={r.data.totalAlerts} />
    </>
  );
}

// ───────────── Équipements ─────────────

function EquipmentTab({ period }: { period: ReportPeriod }) {
  const { t } = useTranslation();
  const r = useReport<EquipmentReport>('equipment', period);
  if (!r.data) return <Loading r={r} />;
  const { kpis, byState, issues, commands } = r.data;
  const ISSUE_COLOR: Record<string, string> = {
    strap_cut: 'var(--color-alert)',
    clasp_forced: 'var(--color-alert)',
    offline: 'var(--color-off)',
    never_seen: 'var(--color-off)',
    low_battery: 'var(--color-watch)',
    sim_suspended: 'var(--color-info)',
  };
  return (
    <>
      <Kpis>
        <Kpi icon={Radio} tone="bg-sage text-forest" label={t('adm.reports.eq.active')} value={kpis.active} hint={t('adm.reports.eq.total', { count: kpis.devices, assigned: kpis.assigned })} />
        <Kpi icon={Wifi} tone="bg-ok-soft text-ok" label={t('adm.reports.eq.online')} value={pct(kpis.onlinePct)} hint={t('adm.reports.eq.onlineHint', { count: kpis.online })} />
        <Kpi icon={BatteryLow} tone="bg-watch-soft text-watch" label={t('adm.reports.eq.battery')} value={pct(kpis.avgBatteryPct)} hint={t('adm.reports.eq.lowThreshold', { pct: kpis.lowBatteryPct })} />
        <Kpi icon={ShieldAlert} tone="bg-info-soft text-info" label={t('adm.reports.eq.ack')} value={pct(kpis.commandAckPct)} hint={t('adm.reports.eq.ackHint')} />
      </Kpis>

      <div className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-3">
        <Panel title={t('adm.reports.eq.byState')}>
          <HBars rows={DEVICE_STATES.map((s) => ({ key: s, label: t(`adm.collars.state.${s}`), value: byState[s] }))} />
        </Panel>
        <Panel title={t('adm.reports.eq.issues')}>
          <HBars
            rows={Object.entries(issues)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => ({ key: k, label: t(`deviceIssue.${k}`), value: n, color: ISSUE_COLOR[k] }))}
          />
        </Panel>
        <Panel title={t(`adm.reports.eq.commands`)}>
          <HBars
            format={(v) => `${v} %`}
            rows={Object.entries(commands).map(([k, c]) => ({
              key: k,
              label: t(`collar.cmd.${k}`),
              value: c.total ? Math.round((c.acknowledged / c.total) * 100) : 0,
              hint: t('adm.reports.eq.ackCount', { ack: c.acknowledged, total: c.total }),
            }))}
          />
        </Panel>
      </div>

      <h2 className="section-title">{t('adm.reports.eq.table')}</h2>
      <Table
        head={[
          { label: t('adm.reports.col.collar') },
          { label: t('adm.reports.col.animal') },
          { label: t('adm.reports.col.battery'), right: true },
          { label: t('adm.reports.col.lastSeen') },
          { label: t('adm.reports.col.issues') },
        ]}
      >
        {r.data.devices.map((d) => (
          <tr key={d.id} className={tr}>
            <td className={td}>
              <b className="tabular-nums">{d.serial}</b>
              <div className="text-muted">{t(`adm.collars.state.${d.state}`)}</div>
            </td>
            <td className={td}>
              {d.animalName ?? '—'}
              {d.farmName && <div className="text-muted">{d.farmName}</div>}
            </td>
            <td className={`${td} text-right tabular-nums`}>{d.batteryPct === null ? '—' : `${d.batteryPct} %`}</td>
            <td className={`${td} tabular-nums`}>{d.lastSeenAt ? dateTime(d.lastSeenAt) : '—'}</td>
            <td className={td}>
              <div className="flex flex-wrap gap-1">
                {d.issues.length === 0
                  ? d.state === 'active' && <Pill tone="ok">{t('adm.reports.eq.ok')}</Pill>
                  : d.issues.map((i) => (
                      <Pill key={i} tone={i === 'strap_cut' || i === 'clasp_forced' ? 'alert' : i === 'low_battery' ? 'watch' : 'off'}>
                        {t(`deviceIssue.${i}`)}
                      </Pill>
                    ))}
              </div>
            </td>
          </tr>
        ))}
      </Table>
      <Shown shown={r.data.devices.length} total={r.data.totalDevices} />
      <p className="mt-2 text-sm text-muted">{t('adm.reports.eq.note', { period: t(`adm.reports.periods.${period}`) })}</p>
    </>
  );
}
