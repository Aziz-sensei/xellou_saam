import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowUpCircle,
  BatteryLow,
  CircleCheck,
  CircleOff,
  HeartPulse,
  LockOpen,
  MapPinOff,
  MessageSquarePlus,
  Phone,
  Radio,
  RotateCcw,
  Scissors,
  Search,
  Siren,
  Syringe,
  Thermometer,
  UserCheck,
  WifiOff,
  Activity,
  type LucideIcon,
} from 'lucide-react';
import { type AlertSeverity, type AlertType, formatDate, formatTime } from '@xellou/shared';
import { AdminHeader, Pill, adminInput, adminSelect } from '../../components/AdminUi';
import { Button, ButtonLink, buttonClass } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { LazyFarmMap } from '../../components/map/LazyFarmMap';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useDebounced } from '../../lib/admin';
import { useAuth } from '../../auth/AuthProvider';
import { useLiveReload } from '../../lib/realtime';
import { timeAgo } from '../../lib/fleet';
import { placeText, type FarmMapData, type Track } from '../../lib/geo';
import { errorMessage } from '../../lib/herd';
import { isOpen, severityTone, type AlertDetail, type AlertItem, type AlertPage } from '../../lib/alerts';

export const ALERT_ICONS: Record<AlertType, LucideIcon> = {
  strap_cut: Scissors,
  clasp_forced: LockOpen,
  critical_health: HeartPulse,
  vet_needed: Thermometer,
  fever: Thermometer,
  geofence_exit: MapPinOff,
  rumination_drop: Activity,
  low_battery: BatteryLow,
  offline: WifiOff,
  health_reminder: Syringe,
};

const SEVERITY_CHIPS = ['all', 'critical', 'high', 'medium'] as const;
const VIEWS = ['open', 'mine', 'closed'] as const;
type View = (typeof VIEWS)[number];

const shortId = (id: string) => `AL-${id.slice(0, 4).toUpperCase()}`;

export function AlertIcon({ type, severity, size = 'md' }: { type: AlertType; severity: AlertSeverity; size?: 'md' | 'sm' }) {
  const Icon = ALERT_ICONS[type] ?? Siren;
  const tone = severityTone(severity);
  const cls = tone === 'alert' ? 'text-alert' : tone === 'watch' ? 'text-watch' : 'text-info';
  return (
    <span className={`grid flex-none place-items-center ${cls} ${size === 'md' ? 'size-10' : 'size-9'}`}>
      <Icon className={size === 'md' ? 'size-6' : 'size-5'} aria-hidden />
    </span>
  );
}

export function SeverityPill({ severity }: { severity: AlertSeverity }) {
  const { t } = useTranslation();
  return <Pill tone={severityTone(severity)}>{t(`severity.${severity}`)}</Pill>;
}

function StatusPill({ status }: { status: AlertItem['status'] }) {
  const { t } = useTranslation();
  // « Nouvelle » est l'état par défaut d'une alerte ouverte : seule la prise en charge ou la clôture mérite une étiquette.
  if (status === 'new') return null;
  const tone = status === 'in_progress' ? 'watch' : status === 'resolved' ? 'ok' : 'off';
  return <Pill tone={tone}>{t(`adm.alerts.status.${status}`)}</Pill>;
}

/** Centre d'alertes de l'équipe (A6, maquette retenue) : liste à gauche, détail et actions à droite. */
export function AlertsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view = (VIEWS as readonly string[]).includes(params.get('vue') ?? '') ? (params.get('vue') as View) : 'open';
  const severity = params.get('gravite') ?? 'all';
  const selectedId = params.get('id');
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q.trim());

  const qs = new URLSearchParams({
    status: view === 'closed' ? 'closed' : 'open',
    limit: '100',
    ...(view === 'mine' ? { mine: 'true' } : {}),
    ...(severity !== 'all' ? { severity } : {}),
    ...(dq ? { q: dq } : {}),
  });
  const { data, error, loading, reload } = useApi<AlertPage>(`/alerts?${qs}`);
  useLiveReload(['alert', 'reconnect'], reload);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
    if ('gravite' in patch || 'vue' in patch) setPinned(null);
  };

  const items = data?.items ?? [];
  // Sans choix explicite, la première alerte est affichée… et le reste, même si une nouvelle arrive
  // en direct en haut de la liste (on ne change pas d'alerte sous les yeux de la personne).
  const [pinned, setPinned] = useState<string | null>(null);
  const first = items[0]?.id ?? null;
  useEffect(() => {
    if (!selectedId && !pinned && first) setPinned(first);
  }, [selectedId, pinned, first]);
  const current = selectedId ?? pinned ?? first;

  return (
    <>
      <AdminHeader title={t('admin.alerts')}>
        <label className="flex h-11 w-[min(320px,80vw)] items-center gap-2 rounded-xl border-2 border-line bg-white px-3 text-muted">
          <Search className="size-5" aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none"
            placeholder={t('adm.alerts.search')}
            aria-label={t('adm.alerts.search')}
          />
        </label>
      </AdminHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {SEVERITY_CHIPS.map((s) => {
          const on = severity === s;
          const n = data?.counts[s === 'all' ? 'all' : s];
          return (
            <button
              key={s}
              type="button"
              onClick={() => set({ gravite: s === 'all' ? null : s, id: null })}
              className={`inline-flex min-h-11 items-center gap-2 rounded-lg border-2 px-4 text-sm font-bold ${
                on ? 'border-nuit bg-nuit text-white' : 'border-line bg-surface text-ink hover:border-ink-2'
              }`}
              aria-pressed={on}
            >
              {s === 'critical' && <Siren className="size-4" aria-hidden />}
              {t(`adm.alerts.chip.${s}`)}
              {n !== undefined && <span className={on ? 'opacity-90' : 'text-muted'}>· {n}</span>}
            </button>
          );
        })}
        <select
          className={`${adminSelect} ml-auto`}
          value={view}
          onChange={(e) => set({ vue: e.target.value === 'open' ? null : e.target.value, id: null })}
          aria-label={t('adm.alerts.view')}
        >
          {VIEWS.map((v) => (
            <option key={v} value={v}>
              {t(`adm.alerts.views.${v}`)}
            </option>
          ))}
        </select>
      </div>

      {loading && !data && <Skeleton rows={5} />}
      {!data && error != null && <LoadError error={error} onRetry={reload} />}
      {data && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
          <ul
            className={`card overflow-hidden p-0 ${selectedId ? 'hidden lg:block' : ''}`}
            aria-label={t('adm.alerts.list')}
          >
            {items.length === 0 && (
              <li className="grid justify-items-center gap-2 p-8 text-center text-ink-2">
                <CircleCheck className="size-9 text-ok" aria-hidden />
                {t(view === 'closed' ? 'adm.alerts.noneClosed' : 'adm.alerts.none')}
              </li>
            )}
            {items.map((a) => {
              const on = a.id === current;
              return (
                <li key={a.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() => set({ id: a.id })}
                    className={`flex w-full items-start gap-3 px-4 py-3.5 text-left ${
                      on ? 'bg-sage shadow-[inset_4px_0_0_var(--color-nuit)]' : 'hover:bg-line-2'
                    }`}
                    aria-current={on}
                  >
                    <AlertIcon type={a.type} severity={a.severity} />
                    <span className="min-w-0 flex-1">
                      <b className="block text-sm">{t(`adm.alerts.type.${a.type}`)}</b>
                      <span className="block truncate text-sm text-ink-2">
                        {a.animal?.name ?? '—'} · {a.farm.region} · {timeAgo(t, a.raisedAt)}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        <SeverityPill severity={a.severity} />
                        <StatusPill status={a.status} />
                        {a.assignee && <Pill tone="info">{a.assignee.fullName}</Pill>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={selectedId ? '' : 'hidden lg:block'}>
            {current ? (
              <AlertPanel key={current} id={current} onBack={() => set({ id: null })} onChanged={reload} />
            ) : (
              <div className="card p-8 text-center text-ink-2">{t('adm.alerts.pick')}</div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function AlertPanel({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data: a, error, reload, setData } = useApi<AlertDetail>(`/alerts/${id}`);
  const { data: map } = useApi<FarmMapData>(a ? `/farms/${a.farm.id}/map` : null);
  const { data: track } = useApi<Track>(a?.animal ? `/animals/${a.animal.id}/track?hours=12` : null);
  const { data: people } = useApi<{ id: string; fullName: string; role: string }[]>(
    a?.can.handle ? '/alerts/assignees' : null,
  );
  useLiveReload(['alert', 'reconnect'], reload);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  // Autre alerte affichée : l'ancien message d'erreur disparaît.
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setProblem(null);
  }

  if (!a) {
    return error != null ? <LoadError error={error} onRetry={reload} /> : <Skeleton rows={6} />;
  }

  async function act(body: object) {
    setBusy(true);
    setProblem(null);
    try {
      setData(await api<AlertDetail>(`/alerts/${id}/actions`, { method: 'POST', body }));
      onChanged();
      return true;
    } catch (e) {
      setProblem(errorMessage(t, e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const open = isOpen(a.status);
  const where = a.place && a.place.kind !== 'nozone' ? placeText(t, a.place) : null;
  const sub = [a.animal?.name, a.farm.name, a.owner.fullName].filter(Boolean).join(' · ');
  const sms = a.sent.filter((s) => s.channel === 'sms');
  const inApp = a.sent.filter((s) => s.channel === 'in_app').reduce((n, s) => n + s.count, 0);

  return (
    <section className="card grid gap-5 p-5" aria-labelledby="alert-title">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-muted lg:hidden">
        <ArrowLeft className="size-4" aria-hidden />
        {t('adm.alerts.backToList')}
      </button>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <SeverityPill severity={a.severity} />
          <StatusPill status={a.status} />
          <span>
            {shortId(a.id)} · {timeAgo(t, a.raisedAt)}
          </span>
        </div>
        <h2 id="alert-title" className="font-display text-2xl leading-tight font-bold">
          {t(`adm.alerts.type.${a.type}`)}
        </h2>
        <p className="m-0 text-base text-ink-2">
          {sub}
          {where && ` — ${where}`}
          {a.device && (
            <>
              {' · '}
              <Link to={`/admin/colliers/${a.device.id}`} className="font-bold text-nuit underline-offset-2 hover:underline">
                {a.device.serial}
              </Link>
            </>
          )}
        </p>
        <p className="m-0 text-sm text-ink-2">
          {a.assignee ? t('adm.alerts.followedBy', { name: a.assignee.fullName }) : open ? t('adm.alerts.nobody') : null}
        </p>
      </div>

      {map && (
        <LazyFarmMap
          label={t('nav.map')}
          className="h-[260px] overflow-hidden rounded-lg border border-line"
          center={map.farm.center}
          zones={map.zones}
          animals={a.animal ? map.animals.filter((x) => x.id === a.animal!.id) : []}
          selectedId={a.animal?.id ?? null}
          track={track?.points}
        />
      )}

      <div>
        <h3 className="mb-2 text-base font-bold">{t('adm.alerts.history')}</h3>
        <ol className="grid gap-0">
          {a.events.map((e, i) => (
            <li key={e.id} className="relative grid grid-cols-[18px_1fr] gap-3 pb-3.5">
              {i < a.events.length - 1 && <span className="absolute top-5 bottom-0 left-[8px] w-0.5 bg-line" aria-hidden />}
              <span
                className={`mt-1 size-[18px] rounded-full border-[3px] bg-surface ${
                  e.kind === 'raised' ? 'border-alert' : e.kind.includes('resol') || e.kind === 'false_alarm' ? 'border-ok' : 'border-emerald'
                }`}
                aria-hidden
              />
              <div>
                <b className="block text-sm">
                  {t(`adm.alerts.event.${e.kind}`, { defaultValue: e.kind })}
                  {e.actor && <span className="font-normal text-ink-2"> — {e.actor.fullName}</span>}
                </b>
                {e.note && <p className="m-0 text-sm text-ink">{e.note}</p>}
                <span className="text-xs text-muted">
                  {formatDate(new Date(e.at))} {formatTime(new Date(e.at))}
                </span>
              </div>
            </li>
          ))}
        </ol>
        {(inApp > 0 || sms.length > 0) && (
          <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-ink-2">
            <Radio className="size-4" aria-hidden />
            {t('adm.alerts.sentTo', { count: inApp })}
            {sms.map((s) => (
              <Pill key={s.status} tone={s.status === 'failed' ? 'alert' : s.status === 'queued' ? 'watch' : 'ok'}>
                {t(`adm.alerts.sms.${s.status}`, { count: s.count })}
              </Pill>
            ))}
          </p>
        )}
      </div>

      {problem && <Notice tone="error">{problem}</Notice>}

      {!a.can.handle ? (
        <Notice tone="info">{t('adm.alerts.readOnly')}</Notice>
      ) : open ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2.5">
            {a.assignee?.id !== user?.id && (
              <Button size="sm" variant="primary" disabled={busy} onClick={() => void act({ action: 'take' })}>
                <UserCheck aria-hidden />
                {t('adm.alerts.take')}
              </Button>
            )}
            {a.owner.phone && (
              <a href={`tel:${a.owner.phone}`} className={buttonClass({ size: 'sm' })}>
                <Phone className="size-5" aria-hidden />
                {t('adm.alerts.callBreeder')}
              </a>
            )}
            {a.animal && (
              <ButtonLink size="sm" to={`/admin/animaux/${a.animal.id}`}>{t('adm.alerts.seeAnimal')}</ButtonLink>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              className={adminSelect}
              value=""
              disabled={busy || !people}
              onChange={(e) => e.target.value && void act({ action: 'assign', userId: e.target.value })}
              aria-label={t('adm.alerts.assign')}
            >
              <option value="">{t('adm.alerts.assign')}</option>
              {people?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {t(`roles.${p.role}`)}
                </option>
              ))}
            </select>
            {a.severity !== 'critical' && (
              <Button size="sm" disabled={busy} onClick={() => void act({ action: 'escalate' })}>
                <ArrowUpCircle aria-hidden />
                {t('adm.alerts.escalate')}
              </Button>
            )}
          </div>
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) void act({ action: 'comment', note: note.trim() }).then((ok) => ok && setNote(''));
            }}
          >
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={500}
              className={`${adminInput} h-auto py-2`}
              placeholder={t('adm.alerts.notePlaceholder')}
              aria-label={t('adm.alerts.note')}
            />
            <div className="flex flex-wrap gap-2.5">
              <Button size="sm" type="submit" disabled={busy || !note.trim()}>
                <MessageSquarePlus aria-hidden />
                {t('adm.alerts.comment')}
              </Button>
              <Button
                size="sm"
                variant="ok"
                className="ml-auto"
                disabled={busy}
                onClick={() => void act({ action: 'resolve', ...(note.trim() ? { note: note.trim() } : {}) }).then((ok) => ok && setNote(''))}
              >
                <CircleCheck aria-hidden />
                {t('adm.alerts.resolve')}
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void act({ action: 'false_alarm', ...(note.trim() ? { note: note.trim() } : {}) }).then((ok) => ok && setNote(''))}
              >
                <CircleOff aria-hidden />
                {t('adm.alerts.falseAlarm')}
              </Button>
            </div>
          </form>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-ink-2">
            {a.resolvedAt && t('adm.alerts.closedAt', { date: formatDate(new Date(a.resolvedAt)), time: formatTime(new Date(a.resolvedAt)) })}
          </span>
          <Button size="sm" disabled={busy} onClick={() => void act({ action: 'reopen' })} className="ml-auto">
            <RotateCcw aria-hidden />
            {t('adm.alerts.reopen')}
          </Button>
        </div>
      )}
    </section>
  );
}
