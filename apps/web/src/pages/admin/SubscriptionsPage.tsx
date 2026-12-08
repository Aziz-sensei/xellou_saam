import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BellRing, CalendarPlus, CircleCheck, Gauge, PhoneOff, RotateCcw, Search, Wallet } from 'lucide-react';
import { formatDate, formatFcfa, formatSenegalPhone, PRICING_TIERS, type SubscriptionState } from '@xellou/shared';
import { AdminField, AdminHeader, adminInput, adminSelect, Modal, Pill } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useAuth } from '../../auth/AuthProvider';
import { api, ApiError } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useDebounced } from '../../lib/admin';
import { useLiveReload } from '../../lib/realtime';
import { reminderLabel, useSettings } from '../../lib/settings';
import { errorMessage } from '../../lib/herd';
import {
  providerName,
  stateTone,
  type AdminPayment,
  type SubscriptionList,
  type SubscriptionRow,
} from '../../lib/billing';

type Filter = '' | SubscriptionState | 'none';

/** Super admin et finance changent l'argent ou les jours ; le support peut relancer. */
const canWrite = (role?: string) => role === 'super_admin' || role === 'finance';

/** Équipe : abonnements et paiements (écran A8, maquette retenue). */
export function SubscriptionsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const writer = canWrite(user?.role);
  const settings = useSettings();
  const [state, setState] = useState<Filter>('');
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const params = new URLSearchParams();
  if (state) params.set('state', state);
  if (query) params.set('q', query);
  const subs = useApi<SubscriptionList>(`/billing/subscriptions${params.size ? `?${params}` : ''}`);
  const pays = useApi<AdminPayment[]>('/billing/payments?limit=20');
  const [adjusting, setAdjusting] = useState<SubscriptionRow | null>(null);
  const [refunding, setRefunding] = useState<AdminPayment | null>(null);
  const [flash, setFlash] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const reloadAll = () => {
    subs.reload();
    pays.reload();
  };
  useLiveReload(['billing', 'reconnect'], reloadAll, 500);

  if (!subs.data) {
    return (
      <>
        <AdminHeader title={t('admin.subscriptions')} />
        {subs.loading ? <Skeleton rows={5} /> : <LoadError error={subs.error} onRetry={subs.reload} />}
      </>
    );
  }
  const { counts } = subs.data;

  async function remind(r: SubscriptionRow) {
    setFlash(null);
    try {
      await api(`/billing/farms/${r.farmId}/remind`, { method: 'POST' });
      setFlash({ tone: 'success', text: t('adm.subs.reminded', { name: r.owner.fullName }) });
    } catch (e) {
      setFlash({ tone: 'error', text: errorMessage(t, e) });
    }
  }

  const kpis = [
    { icon: CircleCheck, label: t('adm.subs.kpi.active'), value: counts.active, tone: 'bg-ok-soft text-ok' },
    { icon: BellRing, label: t('adm.subs.kpi.overdue'), value: counts.overdue, tone: 'bg-info-soft text-info' },
    { icon: Gauge, label: t('adm.subs.kpi.degraded', { degraded: settings.degradedAfterDaysPastDue }), value: counts.degraded, tone: 'bg-watch-soft text-watch' },
    { icon: PhoneOff, label: t('adm.subs.kpi.suspended', { suspended: settings.suspendedAfterDaysPastDue }), value: counts.suspended, tone: 'bg-alert-soft text-alert' },
  ];
  const steps = [
    { color: 'var(--color-info)', title: t('adm.subs.step.before', { days: settings.reminderDaysLeft.map(reminderLabel).join(', ') }), text: t('adm.subs.step.beforeText') },
    { color: 'var(--color-gold)', title: `J+${settings.degradedAfterDaysPastDue}`, text: t('adm.subs.step.degradedText') },
    { color: 'var(--color-alert)', title: `J+${settings.suspendedAfterDaysPastDue}`, text: t('adm.subs.step.suspendedText') },
    { color: 'var(--color-emerald)', title: t('adm.subs.step.paid'), text: t('adm.subs.step.paidText') },
  ];

  return (
    <>
      <AdminHeader title={t('admin.subscriptions')}>
        <span className="text-sm text-muted">
          {t('adm.subs.money', {
            mrr: formatFcfa(subs.data.mrrFcfa),
            month: formatFcfa(subs.data.collectedThisMonthFcfa),
          })}
        </span>
      </AdminHeader>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="card flex items-center gap-3 p-4">
            <span className={`grid size-12 place-items-center rounded-lg ${k.tone}`}>
              <k.icon className="size-6" aria-hidden />
            </span>
            <div>
              <b className="font-display text-2xl">{k.value}</b>
              <div className="text-sm text-ink-2">{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      <h2 className="section-title">{t('adm.subs.ifUnpaid')}</h2>
      <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((s) => (
          <li key={s.title} className="card border-t-4 p-4" style={{ borderTopColor: s.color }}>
            <b>{s.title}</b>
            <p className="m-0 mt-1 text-sm text-ink-2">{s.text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted">{t('adm.subs.decisions')}</p>

      <h2 className="section-title">{t('adm.subs.prices')}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {PRICING_TIERS.map((p) => (
          <div key={p.id} className="card p-4">
            <b>{t(`adm.subs.tier.${p.id}`)}</b>
            <div className="text-sm text-muted">
              {p.maxAnimals
                ? t('adm.subs.range', { min: p.minAnimals, max: p.maxAnimals })
                : t('adm.subs.rangeMore', { min: p.minAnimals })}
            </div>
            <div className="mt-2 font-display text-2xl font-bold">{formatFcfa(p.pricePerAnimalMonthFcfa)}</div>
            <div className="text-sm text-muted">{t('adm.subs.perAnimal')}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">{t('adm.subs.singleTier')}</p>

      <h2 className="section-title">{t('adm.subs.list')}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label className="flex h-11 w-full max-w-md items-center gap-2 rounded-xl border-2 border-field bg-surface px-3 focus-within:border-ink">
          <Search className="size-5 text-muted" aria-hidden />
          <input
            className="min-w-0 flex-1 bg-transparent outline-none"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('adm.subs.search')}
            aria-label={t('adm.subs.search')}
          />
        </label>
        <select className={adminSelect} value={state} onChange={(e) => setState(e.target.value as Filter)} aria-label={t('adm.subs.stateFilter')}>
          <option value="">{t('adm.subs.allStates')}</option>
          {(['active', 'overdue', 'degraded', 'suspended', 'none'] as const).map((s) => (
            <option key={s} value={s}>
              {t(`adm.subs.state.${s}`)} ({counts[s]})
            </option>
          ))}
        </select>
      </div>
      {flash && (
        <div className="mb-3">
          <Notice tone={flash.tone}>{flash.text}</Notice>
        </div>
      )}
      {subs.data.items.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.subs.empty')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-stack w-full min-w-[900px] border-collapse text-left text-sm">
            <thead className="border-b border-line text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.farm')}</th>
                <th className="px-4 py-3 text-right font-bold">{t('adm.subs.col.animals')}</th>
                <th className="px-4 py-3 text-right font-bold">{t('adm.subs.col.monthly')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.paidUntil')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.state')}</th>
                <th className="px-4 py-3 font-bold">
                  <span className="sr-only">{t('adm.subs.col.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {subs.data.items.map((r) => (
                <tr key={r.farmId} className="border-b border-line-2 last:border-0">
                  <td className="px-4 py-3">
                    <Link to={`/admin/eleveurs/${r.owner.id}`} className="font-bold hover:underline">
                      {r.farmName}
                    </Link>
                    <div className="text-muted">
                      {r.owner.fullName}
                      {r.owner.phone && <span className="tabular-nums"> · +221 {formatSenegalPhone(r.owner.phone)}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <b>{r.equippedAnimals}</b>
                    {r.pricePerAnimalFcfa !== null && (
                      <div className="text-muted">× {formatFcfa(r.pricePerAnimalFcfa)}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{formatFcfa(r.monthlyFcfa)}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {r.paidUntil ? formatDate(new Date(r.paidUntil)) : '—'}
                    {r.daysLeft !== null && (
                      <div className={r.daysLeft < 0 ? 'font-bold text-alert' : 'text-muted'}>
                        {r.daysLeft < 0 ? t('adm.subs.late', { count: -r.daysLeft }) : t('adm.subs.left', { count: r.daysLeft })}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={stateTone(r.state)}>{t(`adm.subs.state.${r.state ?? 'none'}`)}</Pill>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {r.equippedAnimals > 0 && (
                        <Button size="sm" onClick={() => void remind(r)}>
                          <BellRing aria-hidden />
                          {t('adm.subs.remind')}
                        </Button>
                      )}
                      {writer && (
                        <Button size="sm" onClick={() => setAdjusting(r)}>
                          <CalendarPlus aria-hidden />
                          {t('adm.subs.adjustShort')}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="section-title">{t('adm.subs.payments')}</h2>
      {!pays.data ? (
        pays.loading ? <Skeleton rows={3} /> : <LoadError error={pays.error} onRetry={pays.reload} />
      ) : pays.data.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.subs.noPayments')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-stack w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="border-b border-line text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.client')}</th>
                <th className="px-4 py-3 text-right font-bold">{t('adm.subs.col.amount')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.method')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.status')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.subs.col.date')}</th>
                <th className="px-4 py-3 font-bold">
                  <span className="sr-only">{t('adm.subs.col.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pays.data.map((p) => (
                <tr key={p.id} className="border-b border-line-2 last:border-0">
                  <td className="px-4 py-3">
                    <b>{p.ownerName ?? '—'}</b>
                    <div className="text-muted">{p.farmName}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{formatFcfa(p.amountFcfa)}</td>
                  <td className="px-4 py-3">
                    {providerName(p.provider)}
                    {p.transferId && <div className="text-xs font-bold text-gold">{t('adm.reports.object.transfer')}</div>}
                    {p.reference && <div className="font-mono text-xs text-muted">{p.reference}</div>}
                  </td>
                  <td className="px-4 py-3">
                    {p.status !== 'confirmed' && (
                      <Pill tone={p.status === 'failed' ? 'alert' : p.status === 'pending' ? 'watch' : 'off'}>
                        {t(`adm.subs.payStatus.${p.status}`)}
                      </Pill>
                    )}
                    {p.failureReason && <div className="text-xs text-muted">{p.failureReason}</div>}
                  </td>
                  <td className="px-4 py-3 text-muted tabular-nums">{formatDate(new Date(p.confirmedAt ?? p.createdAt))}</td>
                  <td className="px-4 py-3 text-right">
                    {writer && p.status === 'confirmed' && (
                      <Button size="sm" variant="dangerOutline" onClick={() => setRefunding(p)}>
                        <RotateCcw aria-hidden />
                        {t('adm.subs.refund')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adjusting && (
        <Modal title={t('adm.subs.adjustTitle', { farm: adjusting.farmName })} onClose={() => setAdjusting(null)}>
          <NoteForm
            withDays
            submitLabel={t('adm.subs.adjust')}
            onCancel={() => setAdjusting(null)}
            onSubmit={(body) => api(`/billing/farms/${adjusting.farmId}/adjust`, { method: 'POST', body })}
            onDone={() => {
              setFlash({ tone: 'success', text: t('adm.subs.adjusted', { farm: adjusting.farmName }) });
              setAdjusting(null);
              reloadAll();
            }}
          />
        </Modal>
      )}
      {refunding && (
        <Modal
          title={t('adm.subs.refundTitle', { amount: formatFcfa(refunding.amountFcfa), name: refunding.ownerName ?? '' })}
          onClose={() => setRefunding(null)}
        >
          <p className="mt-0 text-ink-2">{t('adm.subs.refundExplain', { days: refunding.days ?? 30 })}</p>
          <NoteForm
            submitLabel={t('adm.subs.refund')}
            danger
            onCancel={() => setRefunding(null)}
            onSubmit={(body) => api(`/payments/${refunding.id}/refund`, { method: 'POST', body })}
            onDone={() => {
              setFlash({ tone: 'success', text: t('adm.subs.refunded') });
              setRefunding(null);
              reloadAll();
            }}
          />
        </Modal>
      )}
    </>
  );
}

/** Raison obligatoire (journal d'audit) ; nombre de jours pour un ajustement. */
function NoteForm({
  withDays = false,
  danger = false,
  submitLabel,
  onSubmit,
  onDone,
  onCancel,
}: {
  withDays?: boolean;
  danger?: boolean;
  submitLabel: string;
  onSubmit: (body: { note: string; days?: number }) => Promise<unknown>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [days, setDays] = useState('7');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setErrors({});
    setFailure(null);
    try {
      await onSubmit({ note, ...(withDays ? { days: Number(days.replace(/\s/g, '')) || 0 } : {}) });
      onDone();
    } catch (e) {
      setFailure(errorMessage(t, e));
      if (e instanceof ApiError && e.errors) setErrors(Object.fromEntries(e.errors.map((x) => [x.field, x.message])));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      {withDays && (
        <AdminField label={t('adm.subs.days')} error={errors.days}>
          <input className={adminInput} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-invalid={!!errors.days} />
        </AdminField>
      )}
      <AdminField label={t('adm.subs.note')} error={errors.note}>
        <textarea className={`${adminInput} h-24 py-2`} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!errors.note} />
      </AdminField>
      {failure && <Notice tone="error">{failure}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>
          <Wallet aria-hidden />
          {submitLabel}
        </Button>
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
      </div>
    </form>
  );
}
