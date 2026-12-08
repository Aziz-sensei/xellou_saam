import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Handshake, Hourglass, QrCode, Undo2, X } from 'lucide-react';
import { formatDate, formatFcfa, formatPassportCode } from '@xellou/shared';
import { Button } from './Button';
import { ListenButton } from './ListenButton';
import { Notice } from './Notice';
import { api } from '../lib/api';
import { downloadFile } from '../lib/reports';
import { errorMessage, type AnimalDetail } from '../lib/herd';
import { useSettings } from '../lib/settings';
import { passportFile, type Transfer } from '../lib/transfers';

/** « 780000002 » → « 78 000 00 02 » pendant la saisie. */
const typing = (v: string) =>
  v
    .replace(/\D/g, '')
    .slice(0, 9)
    .replace(/^(\d{2})(\d{0,3})(\d{0,2})(\d{0,2}).*$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '));

/**
 * Passeport (lot 11) : code du passeport, téléchargement du PDF (avec code QR de vérification),
 * et, pour le propriétaire, la vente de la bête à un autre éleveur (RG‑13).
 */
export function PassportCard({ animal: a, onChange }: { animal: AnimalDetail; onChange: () => void }) {
  const { t } = useTranslation();
  const { transferFeeFcfa } = useSettings();
  const [selling, setSelling] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState<'pdf' | 'sell' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const pending = a.pendingTransfer;

  async function download() {
    setBusy('pdf');
    setError(null);
    try {
      await downloadFile(`/animals/${a.id}/passport.pdf`, passportFile(a.name));
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(null);
    }
  }

  async function sell(e: FormEvent) {
    e.preventDefault();
    if (phone.replace(/\D/g, '').length !== 9) {
      setError(t('errors.invalid_phone'));
      return;
    }
    setBusy('sell');
    setError(null);
    try {
      await api<Transfer>(`/animals/${a.id}/transfers`, { method: 'POST', body: { buyerPhone: phone } });
      setSelling(false);
      setPhone('');
      setSent(true);
      onChange();
    } catch (err) {
      setError(errorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    if (!pending) return;
    setBusy('cancel');
    setError(null);
    try {
      await api(`/transfers/${pending.id}/cancel`, { method: 'POST' });
      setSent(false);
      onChange();
    } catch (err) {
      setError(errorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card mt-3 grid gap-4 p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-11 flex-none place-items-center rounded-[13px] bg-gold-soft text-gold">
          <QrCode className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <span className="block text-[15px] text-muted">{t('sale.code')}</span>
          <b className="block text-lg tracking-wider tabular-nums">{formatPassportCode(a.passportCode)}</b>
        </div>
        <Button size="md" className="w-full sm:w-auto" disabled={busy === 'pdf'} onClick={() => void download()}>
          <Download aria-hidden />
          {busy === 'pdf' ? t('sale.downloading') : t('sale.download')}
        </Button>
      </div>

      {pending ? (
        <section className="grid gap-3 rounded-2xl border-2 border-gold bg-gold-soft p-4" aria-live="polite">
          <div className="flex items-start gap-3">
            <Hourglass className="mt-0.5 size-7 flex-none text-gold" aria-hidden />
            <div className="min-w-0 flex-1">
              <h3 className="text-xl font-bold">{t('sale.pendingTitle', { name: pending.buyerName })}</h3>
              <p className="m-0 text-ink-2">
                {t('sale.pendingDetail', {
                  phone: pending.buyerPhone ?? '',
                  amount: formatFcfa(pending.feeFcfa),
                  date: pending.expiresAt ? formatDate(new Date(pending.expiresAt)) : '',
                })}
              </p>
            </div>
            <ListenButton text={t('sale.pendingTitle', { name: pending.buyerName })} compact />
          </div>
          {sent && <Notice tone="success">{t('sale.sent')}</Notice>}
          {a.canSell && (
            <Button variant="dangerOutline" className="w-full sm:w-fit" disabled={busy === 'cancel'} onClick={() => void cancel()}>
              <Undo2 aria-hidden />
              {t('sale.cancel')}
            </Button>
          )}
        </section>
      ) : a.canSell && !selling ? (
        <Button variant="primary" size="xl" full onClick={() => { setSelling(true); setError(null); }}>
          <Handshake aria-hidden />
          {t('sale.sell', { name: a.name })}
        </Button>
      ) : a.canSell ? (
        <form onSubmit={(e) => void sell(e)} className="grid gap-4 rounded-2xl border-2 border-line p-4" noValidate>
          <label htmlFor="buyer-phone" className="font-display text-[24px] leading-tight font-semibold">
            {t('sale.buyerPhone')}
          </label>
          <div className="flex h-[64px] items-stretch overflow-hidden rounded-2xl border-2 border-line bg-surface focus-within:border-emerald focus-within:ring-4 focus-within:ring-emerald/15">
            <span className="grid place-items-center border-r-2 border-line bg-line-2 px-4 text-xl font-bold text-ink-2">
              +221
            </span>
            <input
              id="buyer-phone"
              value={phone}
              onChange={(e) => {
                setPhone(typing(e.target.value));
                setError(null);
              }}
              inputMode="tel"
              type="tel"
              autoComplete="off"
              placeholder="78 000 00 02"
              autoFocus
              className="min-w-0 flex-1 bg-transparent px-4 text-[26px] font-bold tracking-wide tabular-nums outline-none placeholder:font-normal placeholder:text-[#B5BAB6]"
            />
          </div>
          <p className="m-0 text-[17px] text-ink-2">{t('sale.howItWorks', { amount: formatFcfa(transferFeeFcfa) })}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="submit" variant="ok" size="xl" disabled={busy === 'sell'}>
              <Handshake aria-hidden />
              {busy === 'sell' ? t('sale.sending') : t('sale.confirm')}
            </Button>
            <Button size="xl" onClick={() => { setSelling(false); setError(null); }}>
              <X aria-hidden />
              {t('sale.back')}
            </Button>
          </div>
        </form>
      ) : null}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
