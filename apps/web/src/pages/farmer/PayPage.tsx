import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  CalendarX,
  Check,
  ChevronDown,
  CircleCheck,
  FlaskConical,
  Gauge,
  Info,
  Loader,
  PhoneOff,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import { formatDate, formatFcfa } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { Button } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useLive } from '../../lib/realtime';
import { errorMessage } from '../../lib/herd';
import {
  fcfaSpoken,
  longDate,
  planHeadline,
  providerName,
  stateTone,
  type BillingSummary,
  type Payment,
  type Provider,
} from '../../lib/billing';

const POLL_MS = 3000;

/** Payer (écran B8, maquette retenue) : jours payés, recharger un mois avec Wave ou Orange Money. */
export function PayPage() {
  const { t } = useTranslation();
  const { farms, loading: herdLoading } = useHerd();
  const farm = farms[0];
  const { data, error, loading, reload } = useApi<BillingSummary>(farm ? `/billing/farms/${farm.id}` : null);
  const [current, setCurrent] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<Provider | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Une demande en attente (page rechargée pendant la validation) reprend là où elle était.
  useEffect(() => {
    if (data?.pending && !current) setCurrent(data.pending);
  }, [data, current]);

  const settle = useCallback(
    (p: Payment) => {
      setCurrent(null);
      setResult(
        p.status === 'confirmed'
          ? { tone: 'success', text: t('pay.received', { days: p.days ?? 30 }) }
          : { tone: 'error', text: t('pay.failed') },
      );
      reload();
    },
    [reload, t],
  );

  const check = useCallback(async () => {
    if (!current) return;
    const p = await api<Payment>(`/payments/${current.id}`).catch(() => null);
    if (p && p.status !== 'pending') settle(p);
  }, [current, settle]);

  // L'éleveur valide sur son téléphone : on suit l'état (temps réel + vérification régulière).
  useEffect(() => {
    if (!current) return;
    const id = setInterval(() => void check(), POLL_MS);
    return () => clearInterval(id);
  }, [current, check]);
  useLive('billing', () => void check());

  if (herdLoading || (loading && !data)) {
    return (
      <FarmerPage title={t('nav.pay')}>
        <Skeleton rows={4} />
      </FarmerPage>
    );
  }
  if (!data) {
    return (
      <FarmerPage title={t('nav.pay')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  async function pay(provider: Provider) {
    if (!farm) return;
    setBusy(provider);
    setResult(null);
    try {
      const p = await api<Payment>(`/billing/farms/${farm.id}/checkout`, {
        method: 'POST',
        body: { provider },
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      });
      setCurrent(p);
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(null);
    }
  }

  async function simulate(outcome: 'confirmed' | 'failed') {
    if (!current) return;
    try {
      settle(await api<Payment>(`/payments/${current.id}/sandbox`, { method: 'POST', body: { outcome } }));
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(t, e) });
    }
  }

  const headline = planHeadline(t, data);
  const tone = stateTone(data.state);
  const StateIcon =
    data.state === 'suspended' ? PhoneOff : data.state === 'degraded' ? Gauge : tone === 'ok' ? CalendarCheck : CalendarX;
  const left = Math.max(0, Math.min(30, data.daysLeft ?? 0));
  const iconCls = { ok: 'bg-ok-soft text-ok', watch: 'bg-watch-soft text-watch', alert: 'bg-alert-soft text-alert', info: 'bg-info-soft text-info', off: 'bg-off-soft text-off' }[tone];
  const say = [
    headline,
    data.quote ? t('pay.sayRecharge', { amount: fcfaSpoken(data.quote.amountFcfa) }) : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <FarmerPage title={t('nav.pay')} say={say}>
      <section className="card p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className={`grid size-16 flex-none place-items-center rounded-[18px] ${iconCls}`}>
            <StateIcon className="size-9" aria-hidden />
          </span>
          <div className="min-w-[12rem] flex-1">
            <h2 className="font-display text-[28px] leading-tight font-semibold md:text-[32px]">{headline}</h2>
            {data.paidUntil && (
              <p className="m-0 text-lg text-ink-2">
                {(data.daysLeft ?? 0) >= 0
                  ? t('pay.until', { date: longDate(data.paidUntil) })
                  : t('pay.endedOn', { date: longDate(data.paidUntil) })}
              </p>
            )}
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-bold ${iconCls}`}
          >
            {tone === 'ok' ? <CircleCheck className="size-5" aria-hidden /> : <StateIcon className="size-5" aria-hidden />}
            {t(`pay.status.${data.state ?? 'none'}`)}
          </span>
        </div>
        {data.state === 'active' && (
          <>
            <div className="mt-5 flex gap-1" aria-label={t('pay.barLabel', { count: left })} role="img">
              {Array.from({ length: 30 }, (_, k) => (
                <i key={k} className={`h-3.5 flex-1 rounded-full ${k < left ? 'bg-gold' : 'bg-line'}`} />
              ))}
            </div>
            <div className="mt-1.5 flex justify-between text-[15px] text-muted">
              <span>{t('pay.today')}</span>
              {data.paidUntil && <span>{formatDate(new Date(data.paidUntil)).slice(0, 5)}</span>}
            </div>
          </>
        )}
        {data.reduced && (
          <p className="mt-4 mb-0 rounded-2xl bg-watch-soft p-4 text-[17px] text-ink">
            {data.state === 'suspended' ? t('pay.suspendedExplain') : t('pay.degradedExplain')}
          </p>
        )}
      </section>

      {result && (
        <div className="mt-4">
          <Notice tone={result.tone}>{result.text}</Notice>
        </div>
      )}

      <h2 className="section-title">{t('pay.addMonth')}</h2>
      {!data.quote ? (
        <Notice tone="info">{t('pay.noAnimals')}</Notice>
      ) : current ? (
        <section className="card grid gap-4 border-2 border-info p-5 md:p-6" aria-live="polite">
          <div className="flex flex-wrap items-center gap-4">
            <span className="grid size-14 flex-none place-items-center rounded-2xl bg-info-soft text-info">
              <Loader className="size-8 animate-spin" aria-hidden />
            </span>
            <div className="min-w-[12rem] flex-1">
              <h3 className="text-[21px] font-bold">{t('pay.validate', { provider: providerName(current.provider) })}</h3>
              <p className="m-0 text-ink-2">{t('pay.validateHint', { amount: formatFcfa(current.amountFcfa) })}</p>
            </div>
            <ListenButton text={t('pay.validate', { provider: providerName(current.provider) })} compact />
          </div>
          {data.sandbox && (
            <div className="grid gap-3 rounded-2xl border-2 border-dashed border-line p-4">
              <p className="m-0 flex items-center gap-2 font-bold text-ink-2">
                <FlaskConical className="size-5" aria-hidden />
                {t('pay.sandbox')}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button variant="ok" onClick={() => void simulate('confirmed')}>
                  <Check aria-hidden />
                  {t('pay.simulateOk')}
                </Button>
                <Button variant="dangerOutline" onClick={() => void simulate('failed')}>
                  <X aria-hidden />
                  {t('pay.simulateNo')}
                </Button>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCurrent(null)}
            className="inline-flex min-h-11 w-fit items-center gap-2 font-bold text-ink-2 hover:underline"
          >
            <RotateCcw className="size-5" aria-hidden />
            {t('pay.changeMethod')}
          </button>
        </section>
      ) : (
        <section className="card grid gap-4 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-[30px] font-semibold">{formatFcfa(data.quote.amountFcfa)}</div>
              <div className="text-ink-2">
                {t('pay.forAnimals', { count: data.equippedAnimals, days: data.quote.days })}
              </div>
            </div>
            <ListenButton text={t('pay.sayRecharge', { amount: fcfaSpoken(data.quote.amountFcfa) })} compact />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="wave" size="xl" className="flex-[1_1_220px]" disabled={!!busy} onClick={() => void pay('wave')}>
              <Smartphone aria-hidden />
              {t('pay.withWave')}
            </Button>
            <Button variant="om" size="xl" className="flex-[1_1_220px]" disabled={!!busy} onClick={() => void pay('orange_money')}>
              <Smartphone aria-hidden />
              {t('pay.withOm')}
            </Button>
          </div>
          <p className="m-0 text-[15px] text-muted">{t('pay.hint')}</p>
        </section>
      )}

      {data.payments.length > 0 && (
        <>
          <h2 className="section-title">{t('pay.history')}</h2>
          <ul className="card m-0 grid list-none divide-y divide-line-2 px-5 py-1.5">
            {data.payments.map((p) => {
              const ok = p.status === 'confirmed';
              return (
                <li key={p.id} className="flex items-center gap-4 py-3.5">
                  <span
                    className={`grid size-12 flex-none place-items-center rounded-[14px] ${
                      ok ? 'bg-ok-soft text-ok' : 'bg-off-soft text-off'
                    }`}
                  >
                    {ok ? <Check className="size-6" aria-hidden /> : p.status === 'refunded' ? <RotateCcw className="size-6" aria-hidden /> : <X className="size-6" aria-hidden />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="text-lg">{formatFcfa(p.amountFcfa)}</b>
                    <div className="text-muted">
                      {formatDate(new Date(p.confirmedAt ?? p.createdAt))} · {providerName(p.provider)}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 font-bold ${ok ? 'bg-ok-soft text-ok' : 'bg-off-soft text-off'}`}
                  >
                    {ok ? t('pay.plusDays', { count: p.days ?? 30 }) : t(`pay.payStatus.${p.status}`)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {data.pricePerAnimalFcfa !== null && (
        <details className="card group mt-5 p-0">
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 text-lg font-bold">
            <Info className="size-6 text-info" aria-hidden />
            {t('pay.howPrice')}
            <ChevronDown className="ml-auto size-6 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <p className="mt-0 px-5 pb-5 text-ink-2">
            {t('pay.priceExplain', {
              count: data.equippedAnimals,
              price: formatFcfa(data.pricePerAnimalFcfa),
            })}
          </p>
        </details>
      )}
    </FarmerPage>
  );
}
