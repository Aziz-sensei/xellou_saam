import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, SENEGAL_REGIONS } from '@xellou/shared';
import { Button } from './Button';
import { Notice } from './Notice';
import { AdminField, adminInput } from './AdminUi';
import { api, ApiError } from '../lib/api';
import { errorMessage } from '../lib/herd';
import type { BreederDetail } from '../lib/admin';

/** Inscription d'un éleveur et de sa première exploitation (équipe). */
export function BreederForm({
  onCreated,
  onCancel,
}: {
  onCreated: (b: BreederDetail) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState('wo');
  const [farmName, setFarmName] = useState('');
  const [region, setRegion] = useState<string>('Thiès');
  const [commune, setCommune] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setFailure(null);
    setErrors({});
    try {
      onCreated(
        await api<BreederDetail>('/breeders', {
          method: 'POST',
          body: {
            fullName,
            phone,
            language,
            farm: { name: farmName, region, commune: commune || null },
          },
        }),
      );
    } catch (e) {
      setFailure(errorMessage(t, e));
      if (e instanceof ApiError && e.errors) {
        setErrors(Object.fromEntries(e.errors.map((x) => [x.field, x.message])));
      }
      if (e instanceof ApiError && e.code === 'phone_taken')
        setErrors({ phone: t('errors.phone_taken') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <AdminField label={t('adm.breeders.fullName')} error={errors.fullName}>
        <input
          className={adminInput}
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
          autoFocus
          aria-invalid={!!errors.fullName}
        />
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label={t('adm.breeders.phone')} error={errors.phone}>
          <span className="flex">
            <span className="grid place-items-center rounded-l-xl border-2 border-r-0 border-line bg-line-2 px-3 font-bold text-ink-2">
              +221
            </span>
            <input
              className={`${adminInput} rounded-l-none`}
              inputMode="tel"
              placeholder="77 000 00 01"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              aria-invalid={!!errors.phone}
            />
          </span>
        </AdminField>
        <AdminField label={t('adm.breeders.language')}>
          <select
            className={adminInput}
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </AdminField>
      </div>
      <AdminField label={t('adm.breeders.farmName')} error={errors['farm.name']}>
        <input
          className={adminInput}
          value={farmName}
          onChange={(e) => setFarmName(e.target.value)}
          required
          aria-invalid={!!errors['farm.name']}
        />
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label={t('adm.breeders.region')} error={errors['farm.region']}>
          <select className={adminInput} value={region} onChange={(e) => setRegion(e.target.value)}>
            {SENEGAL_REGIONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </AdminField>
        <AdminField label={t('adm.breeders.commune')}>
          <input
            className={adminInput}
            value={commune}
            onChange={(e) => setCommune(e.target.value)}
          />
        </AdminField>
      </div>
      {failure && <Notice tone="error">{failure}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" onClick={onCancel} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button
          size="sm"
          type="submit"
          variant="primary"
          disabled={busy || !fullName || !phone || !farmName}
        >
          {t('adm.breeders.create')}
        </Button>
      </div>
    </form>
  );
}
