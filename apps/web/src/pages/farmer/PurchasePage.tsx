import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Ban,
  Check,
  ChevronRight,
  CircleCheck,
  FlaskConical,
  Handshake,
  Hourglass,
  Loader,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import { ageInMonths, formatDate, formatFcfa } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { Button, ButtonLink } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useLive, useLiveReload } from '../../lib/realtime';
import { ageText, errorMessage } from '../../lib/herd';
import { fcfaSpoken, providerName, type Payment, type Provider } from '../../lib/billing';
import type { MyTransfers, Transfer, TransferView } from '../../lib/transfers';

const POLL_MS = 3000;

/** Mes achats et ventes (RG‑13) : les bêtes qu'on me propose, puis l'historique. */
export function PurchasesPage() {
  const { t } = useTranslation();
  const { data, error, loading, reload } = useApi<MyTransfers>('/transfers');
  useLiveReload(['transfer', 'reconnect'], reload);
  if (loading && !data) {
    return (
      <FarmerPage title={t('sale.purchasesTitle')}>
        <Skeleton rows={3} />
      </FarmerPage>
    );
  }
  if (!data) {
    return (
      <FarmerPage title={t('sale.purchasesTitle')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }
  const empty = !data.incoming.length && !data.history.length;
  return (
    <FarmerPage title={t('sale.purchasesTitle')}>
      {empty && (
        <div className="card grid justify-items-center gap-3 p-8 text-center">
          <Handshake className="size-12 text-muted" aria-hidden />
          <h2 className="font-display text-2xl font-semibold">{t('sale.none')}</h2>
          <p className="m-0 text-ink-2">{t('sale.noneHint')}</p>
        </div>
      )}
      {data.incoming.length > 0 && (
        <ul className="m-0 grid list-none gap-3 p-0">
          {data.incoming.map((tr) => (
            <TransferRow key={tr.id} tr={tr} />
          ))}
        </ul>
      )}
      {data.history.length > 0 && (
        <>
          <h2 className="section-title">{t('sale.historyTitle')}</h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {data.history.map((tr) => (
              <TransferRow key={tr.id} tr={tr} />
            ))}
          </ul>
        </>
      )}
    </FarmerPage>
  );
}

function TransferRow({ tr }: { tr: Transfer }) {
  const { t } = useTranslation();
  const tone = statusTone(tr.status);
  const title =
    tr.role === 'buyer' && tr.status === 'pending'
      ? t('sale.offerTitle', { seller: tr.seller.fullName, name: tr.animal.name })
      : tr.role === 'buyer'
        ? t('sale.boughtRow', { name: tr.animal.name, seller: tr.seller.fullName })
        : t('sale.soldRow', { name: tr.animal.name, buyer: tr.buyer.fullName });
  return (
    <li className={`card p-0 ${tr.status === 'pending' && tr.role === 'buyer' ? 'border-2 border-gold' : ''}`}>
      <Link to={`/eleveur/achats/${tr.id}`} className="flex items-center gap-4 p-4">
        <AnimalPhoto species={tr.animal.species} status="ok" size={56} name={tr.animal.name} photoUrl={null} />
        <div className="min-w-0 flex-1">
          <b className="block text-[19px] leading-snug">{title}</b>
          <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-bold ${tone.cls}`}>
            <tone.Icon className="size-4" aria-hidden />
            {t(`sale.status.${tr.status}`)}
          </span>
        </div>
        <ChevronRight className="size-7 flex-none text-muted" aria-hidden />
      </Link>
    </li>
  );
}

function statusTone(s: Transfer['status']) {
  if (s === 'completed') return { cls: 'bg-ok-soft text-ok', Icon: CircleCheck };
  if (s === 'pending') return { cls: 'bg-gold-soft text-gold', Icon: Hourglass };
  return { cls: 'bg-off-soft text-off', Icon: Ban };
}

/** Une bête qu'on me propose : accepter en payant les frais (Wave / Orange Money) ou refuser. */
export function PurchasePage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const herd = useHerd();
  const { data: tr, error, loading, reload } = useApi<TransferView>(`/transfers/${id}`);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [current, setCurrent] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirmNo, setConfirmNo] = useState(false);

  const settle = useCallback(
    (p: Payment) => {
      setCurrent(null);
      setResult(p.status === 'confirmed' ? null : { tone: 'error', text: t('pay.failed') });
      reload();
      if (p.status === 'confirmed') herd.reload();
    },
    [reload, herd, t],
  );
  const check = useCallback(async () => {
    if (!current) return;
    const p = await api<Payment>(`/payments/${current.id}`).catch(() => null);
    if (p && p.status !== 'pending') settle(p);
  }, [current, settle]);
  useEffect(() => {
    if (!current) return;
    const timer = setInterval(() => void check(), POLL_MS);
    return () => clearInterval(timer);
  }, [current, check]);
  useLive('billing', () => void check());
  useLiveReload(['transfer'], reload);

  if (loading && !tr) {
    return (
      <FarmerPage title={t('sale.purchaseTitle')}>
        <Skeleton rows={3} />
      </FarmerPage>
    );
  }
  if (!tr) {
    return (
      <FarmerPage title={t('sale.purchaseTitle')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const buyer = tr.role === 'buyer';
  const open = tr.status === 'pending';
  const farm = farmId ?? tr.toFarmId ?? tr.buyerFarms[0]?.id ?? null;
  const age = ageText(t, ageInMonths(tr.animal.birthDate ? new Date(tr.animal.birthDate) : null, new Date()));
  const offer = t('sale.offerTitle', { seller: tr.seller.fullName, name: tr.animal.name });
  const say = buyer && open ? `${offer}. ${t('sale.saySay', { amount: fcfaSpoken(tr.feeFcfa) })}` : offer;

  async function pay(provider: Provider) {
    setBusy(provider);
    setResult(null);
    try {
      setCurrent(
        await api<Payment>(`/transfers/${id}/checkout`, {
          method: 'POST',
          body: { provider, ...(farm ? { farmId: farm } : {}) },
          headers: { 'Idempotency-Key': crypto.randomUUID() },
        }),
      );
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
  async function decline() {
    setBusy('decline');
    try {
      await api(`/transfers/${id}/decline`, { method: 'POST' });
      setConfirmNo(false);
      reload();
    } catch (e) {
      setResult({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <FarmerPage title={t('sale.purchaseTitle')} say={say}>
      <Link to="/eleveur/achats" className="mb-4 inline-flex min-h-11 items-center gap-2 text-lg font-bold text-ink-2">
        <ArrowLeft className="size-6" aria-hidden />
        {t('sale.purchasesTitle')}
      </Link>

      <section className="card grid gap-5 p-5 md:grid-cols-[auto_1fr] md:items-center">
        <div className="justify-self-center">
          <AnimalPhoto species={tr.animal.species} status="ok" size={140} name={tr.animal.name} photoUrl={null} />
        </div>
        <div className="grid gap-2 text-center md:text-left">
          <h2 className="font-display text-[30px] leading-tight font-semibold">{tr.animal.name}</h2>
          <p className="m-0 text-lg text-ink-2">
            {[t(`species.${tr.animal.species}`), tr.animal.breed, t(`sex.${tr.animal.sex}`), age].filter(Boolean).join(' · ')}
          </p>
          <p className="m-0 text-lg">
            {buyer
              ? t('sale.from', { seller: tr.seller.fullName, region: tr.seller.region ?? '' })
              : t('sale.to', { buyer: tr.buyer.fullName })}
          </p>
        </div>
      </section>

      {result && (
        <div className="mt-4">
          <Notice tone={result.tone}>{result.text}</Notice>
        </div>
      )}

      {tr.status === 'completed' && (
        <section className="mt-5 grid gap-4 rounded-3xl border-2 border-ok bg-ok-soft p-5 md:flex md:items-center">
          <CircleCheck className="size-12 flex-none text-ok" aria-hidden />
          <div className="flex-1">
            <h2 className="font-display text-2xl font-semibold">
              {buyer ? t('sale.doneBuyer', { name: tr.animal.name }) : t('sale.doneSeller', { name: tr.animal.name })}
            </h2>
            {buyer && <p className="m-0 text-lg text-ink-2">{t('sale.doneBuyerHint')}</p>}
          </div>
          {buyer && (
            <ButtonLink to={`/eleveur/betes/${tr.animal.id}`} variant="ok" size="xl">
              {t('sale.seeAnimal')}
            </ButtonLink>
          )}
        </section>
      )}

      {!open && tr.status !== 'completed' && (
        <div className="mt-5">
          <Notice tone="info">{t(`sale.closed.${tr.status}`)}</Notice>
        </div>
      )}

      {buyer && open && (
        <>
          <h2 className="section-title">{t('sale.acceptTitle')}</h2>
          {current ? (
            <section className="card grid gap-4 border-2 border-info p-5 md:p-6" aria-live="polite">
              <div className="flex flex-wrap items-center gap-4">
                <span className="grid size-14 flex-none place-items-center rounded-2xl bg-info-soft text-info">
                  <Loader className="size-8 animate-spin" aria-hidden />
                </span>
                <div className="min-w-[12rem] flex-1">
                  <h3 className="text-[21px] font-bold">{t('pay.validate', { provider: providerName(current.provider) })}</h3>
                  <p className="m-0 text-ink-2">{t('pay.validateHint', { amount: formatFcfa(current.amountFcfa) })}</p>
                </div>
              </div>
              {tr.sandbox && (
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
                  <div className="font-display text-[30px] font-semibold">{formatFcfa(tr.feeFcfa)}</div>
                  <div className="text-ink-2">{t('sale.feeHint')}</div>
                </div>
                <ListenButton text={say} compact />
              </div>
              {tr.buyerFarms.length > 1 && (
                <label className="grid gap-1.5">
                  <span className="font-bold">{t('sale.whichFarm')}</span>
                  <select
                    value={farm ?? ''}
                    onChange={(e) => setFarmId(e.target.value)}
                    className="min-h-[52px] rounded-[14px] border-2 border-line bg-surface px-3 text-lg"
                  >
                    {tr.buyerFarms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-3">
                <Button variant="wave" size="xl" className="flex-[1_1_220px]" disabled={!!busy || tr.pendingPayment} onClick={() => void pay('wave')}>
                  <Smartphone aria-hidden />
                  {t('pay.withWave')}
                </Button>
                <Button variant="om" size="xl" className="flex-[1_1_220px]" disabled={!!busy || tr.pendingPayment} onClick={() => void pay('orange_money')}>
                  <Smartphone aria-hidden />
                  {t('pay.withOm')}
                </Button>
              </div>
              <p className="m-0 text-[15px] text-muted">
                {t('sale.expires', { date: tr.expiresAt ? formatDate(new Date(tr.expiresAt)) : '' })}
              </p>
            </section>
          )}

          {!current && (
            <div className="mt-8 border-t-2 border-line pt-6">
              {!confirmNo ? (
                <Button variant="dangerOutline" size="xl" full onClick={() => setConfirmNo(true)}>
                  <X aria-hidden />
                  {t('sale.refuse')}
                </Button>
              ) : (
                <section className="grid gap-4 rounded-3xl border-2 border-alert bg-alert-soft p-5" role="alertdialog" aria-labelledby="refuse-title">
                  <h2 id="refuse-title" className="font-display text-2xl font-semibold text-alert">
                    {t('sale.refuseConfirm', { name: tr.animal.name })}
                  </h2>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Button variant="danger" size="xl" disabled={busy === 'decline'} onClick={() => void decline()}>
                      <X aria-hidden />
                      {t('sale.refuseYes')}
                    </Button>
                    <Button size="xl" onClick={() => setConfirmNo(false)}>
                      {t('sale.refuseNo')}
                    </Button>
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </FarmerPage>
  );
}
