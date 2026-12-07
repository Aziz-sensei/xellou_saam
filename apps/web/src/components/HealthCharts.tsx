import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Activity, Gauge, Thermometer, Utensils, Wallet, type LucideIcon } from 'lucide-react';
import { formatDate, formatTime, FLEET_RULES, TELEMETRY_RANGES, type TelemetryRange } from '@xellou/shared';
import { BarChart, LineChart } from './Chart';
import { Skeleton } from './LoadState';
import { useApi } from '../lib/useApi';
import { ApiError } from '../lib/api';
import { ButtonLink } from './Button';
import type { TelemetrySeries } from '../lib/fleet';

const comma = (v: number, d = 1) => v.toFixed(d).replace('.', ',');

export function durationText(t: TFunction, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return t('vitals.min', { m });
  return m ? t('vitals.hm', { h, m: String(m).padStart(2, '0') }) : t('vitals.h', { h });
}

function Card({
  icon: Icon,
  title,
  value,
  word,
  tone,
  children,
}: {
  icon: LucideIcon;
  title: string;
  value?: string;
  word?: string;
  tone: 'ok' | 'alert' | 'watch' | 'off';
  children: React.ReactNode;
}) {
  const toneCls = {
    ok: 'bg-ok-soft text-ok',
    alert: 'bg-alert-soft text-alert',
    watch: 'bg-watch-soft text-watch',
    off: 'bg-off-soft text-off',
  }[tone];
  return (
    <section className="card grid gap-3 p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`grid size-11 flex-none place-items-center rounded-[13px] ${toneCls}`}>
          <Icon className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-muted">{title}</h3>
          {value && <b className="block font-display text-[26px] leading-tight font-semibold">{value}</b>}
        </div>
        {word && (
          <span className={`ml-auto rounded-full px-3 py-1 text-[15px] font-bold ${toneCls}`}>{word}</span>
        )}
      </div>
      {children}
    </section>
  );
}

/**
 * Courbes de santé d'une bête : température, rumination par jour, mouvement.
 * Éleveur : 24 h + 7 jours, sans réglage (KISS). Équipe : choix de la période.
 */
export function HealthCharts({ animalId, admin = false }: { animalId: string; admin?: boolean }) {
  const { t } = useTranslation();
  const [range, setRange] = useState<TelemetryRange>('24h');
  const { data, loading, error } = useApi<TelemetrySeries>(`/animals/${animalId}/telemetry?range=${range}`);

  // Mode réduit (abonnement non payé) : courbes en pause, une phrase et un bouton pour payer.
  if (error instanceof ApiError && error.code === 'plan_reduced') {
    return (
      <div className="card flex flex-wrap items-center gap-4 p-5">
        <Gauge className="size-10 flex-none text-watch" aria-hidden />
        <p className="m-0 min-w-[12rem] flex-1 text-lg text-ink-2">{t('pay.chartsPaused')}</p>
        <ButtonLink to="/eleveur/payer" variant="primary">
          <Wallet aria-hidden />
          {t('nav.pay')}
        </ButtonLink>
      </div>
    );
  }
  if (!data) return loading ? <Skeleton rows={2} /> : null;
  if (!data.points.length && range === '24h') {
    return <p className="card m-0 p-5 text-lg text-ink-2">{t('vitals.noData')}</p>;
  }

  const from = Date.parse(data.from);
  const to = Date.parse(data.to);
  const maxGapMs = data.bucketMin * 60_000 * 2.5;
  const timeLabel = (ms: number) =>
    range === '24h' ? formatTime(new Date(ms)) : formatDate(new Date(ms)).slice(0, 5);
  const temps = data.points.map((p) => ({ t: Date.parse(p.t), v: p.tempC }));
  const acts = data.points.map((p) => ({ t: Date.parse(p.t), v: p.activity }));
  const fever = data.thresholds.feverTempC;

  // Valeurs « maintenant » : dernière heure de mesures.
  const recent = data.points.filter((p) => Date.parse(p.t) >= to - 60 * 60_000);
  const lastTemp = [...data.points].reverse().find((p) => p.tempC !== null)?.tempMaxC ?? null;
  const hot = lastTemp !== null && lastTemp > fever;
  const recentAct = recent.flatMap((p) => (p.activity === null ? [] : [p.activity]));
  const actNow = recentAct.length ? recentAct.reduce((a, b) => a + b, 0) / recentAct.length : null;
  const still = actNow !== null && actNow < FLEET_RULES.immobileActivityMax;

  const days = data.ruminationByDay.slice(-7);
  const today = days.at(-1);
  const base = data.ruminationBaselineMin;
  const lastFull = [...days].reverse().find((d) => !d.partial && d.minutes !== null) ?? today;
  const low =
    base && lastFull?.minutes != null
      ? lastFull.minutes < base * (1 - data.thresholds.ruminationDropPct / 100)
      : false;
  const vals = temps.flatMap((p) => (p.v === null ? [] : [p.v]));

  return (
    <div className="grid gap-4">
      {admin && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('adm.collars.curves')}>
          {(Object.keys(TELEMETRY_RANGES) as TelemetryRange[]).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`h-10 rounded-xl border-2 px-3.5 text-[15px] font-bold ${
                range === r ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink-2'
              }`}
            >
              {t(`vitals.range.${r}`)}
            </button>
          ))}
        </div>
      )}
      <div className={`grid gap-4 ${admin ? 'xl:grid-cols-2' : 'lg:grid-cols-2'}`}>
        <Card
          icon={Thermometer}
          title={`${t('vitals.temp')} · ${admin ? t(`vitals.range.${range}`) : t('vitals.last24h')}`}
          value={lastTemp !== null ? `${comma(lastTemp)} °C` : undefined}
          word={lastTemp !== null ? (hot ? t('vitals.fever') : t('vitals.normal')) : undefined}
          tone={lastTemp === null ? 'off' : hot ? 'alert' : 'ok'}
        >
          <LineChart
            points={temps}
            from={from}
            to={to}
            domain={[38, 40.5]}
            threshold={{ value: fever, label: t('vitals.feverLine', { temp: comma(fever) }) }}
            format={(v) => `${comma(v)}°`}
            timeLabel={timeLabel}
            maxGapMs={maxGapMs}
            label={t('vitals.chartTemp', {
              min: vals.length ? comma(Math.min(...vals)) : '—',
              max: vals.length ? comma(Math.max(...vals)) : '—',
            })}
          />
        </Card>

        <Card
          icon={Utensils}
          title={`${t('vitals.rumination')} · ${t('vitals.last7d')}`}
          value={
            lastFull?.minutes != null
              ? t('vitals.perDay', { value: durationText(t, lastFull.minutes) })
              : undefined
          }
          word={lastFull?.minutes != null ? (low ? t('issue.rumination_drop.detail') : t('vitals.normal')) : undefined}
          tone={lastFull?.minutes == null ? 'off' : low ? 'watch' : 'ok'}
        >
          <BarChart
            bars={days.map((d) => {
              const date = new Date(d.day);
              return {
                key: d.day,
                label: formatDate(date).slice(0, 5),
                v: d.minutes === null ? null : d.minutes / 60,
                partial: d.partial,
                tip: `${formatDate(date)}${d.partial ? ` · ${t('vitals.ongoing')}` : ''}`,
              };
            })}
            reference={
              base ? { value: base / 60, label: t('vitals.usual', { value: durationText(t, base) }) } : undefined
            }
            format={(v) => (Number.isInteger(v) ? `${v} h` : durationText(t, v * 60))}
            label={t('vitals.chartRum')}
          />
        </Card>

        <Card
          icon={Activity}
          title={`${t('vitals.activity')} · ${admin ? t(`vitals.range.${range}`) : t('vitals.last24h')}`}
          word={actNow !== null ? (still ? t('vitals.still') : t('vitals.moving')) : undefined}
          tone={actNow === null ? 'off' : still ? 'watch' : 'ok'}
        >
          <LineChart
            points={acts}
            from={from}
            to={to}
            domain={[0, 100]}
            color="var(--color-forest)"
            format={(v) => String(Math.round(v))}
            timeLabel={timeLabel}
            maxGapMs={maxGapMs}
            label={t('vitals.chartAct')}
            height={150}
          />
        </Card>
      </div>
    </div>
  );
}
