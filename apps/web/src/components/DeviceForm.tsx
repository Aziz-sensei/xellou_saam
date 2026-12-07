import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { Notice } from './Notice';
import { AdminField, adminInput } from './AdminUi';
import { api, ApiError } from '../lib/api';
import { errorMessage } from '../lib/herd';
import type { DeviceDetail } from '../lib/fleet';

/** Enregistrer un collier neuf (création) ou corriger ses identifiants (modification). */
export function DeviceForm({
  device,
  onDone,
  onCancel,
}: {
  device?: DeviceDetail;
  onDone: (d: DeviceDetail) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [serial, setSerial] = useState(device?.serial ?? 'XS-');
  const [radioId, setRadioId] = useState(device?.radioId ?? '');
  const [firmware, setFirmware] = useState(device?.firmware ?? '1.4.2');
  const [simIccid, setSimIccid] = useState(device?.simIccid ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setFailure(null);
    setErrors({});
    const body = { radioId: radioId.trim(), firmware: firmware.trim(), simIccid: simIccid.trim() };
    try {
      onDone(
        device
          ? await api<DeviceDetail>(`/devices/${device.id}`, { method: 'PATCH', body })
          : await api<DeviceDetail>('/devices', { method: 'POST', body: { ...body, serial: serial.trim() } }),
      );
    } catch (e) {
      setFailure(errorMessage(t, e));
      if (e instanceof ApiError && e.errors) {
        setErrors(Object.fromEntries(e.errors.map((x) => [x.field, x.message])));
      }
    } finally {
      setBusy(false);
    }
  }

  const opt = ` (${t('adm.collars.optional')})`;
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      {!device && (
        <AdminField label={t('adm.collars.serial')} error={errors.serial}>
          <input
            className={adminInput}
            value={serial}
            onChange={(e) => setSerial(e.target.value.toUpperCase())}
            aria-invalid={!!errors.serial}
            autoComplete="off"
          />
        </AdminField>
      )}
      <AdminField label={t('adm.collars.firmware')} error={errors.firmware}>
        <input
          className={adminInput}
          value={firmware}
          onChange={(e) => setFirmware(e.target.value)}
          aria-invalid={!!errors.firmware}
        />
      </AdminField>
      <AdminField label={t('adm.collars.radioId') + opt} error={errors.radioId}>
        <input
          className={`${adminInput} font-mono`}
          value={radioId}
          onChange={(e) => setRadioId(e.target.value)}
          aria-invalid={!!errors.radioId}
          autoComplete="off"
        />
      </AdminField>
      <AdminField label={t('adm.collars.sim') + opt} error={errors.simIccid}>
        <input
          className={`${adminInput} font-mono`}
          inputMode="numeric"
          value={simIccid}
          onChange={(e) => setSimIccid(e.target.value)}
          aria-invalid={!!errors.simIccid}
          autoComplete="off"
        />
      </AdminField>
      {failure && <Notice tone="error">{failure}</Notice>}
      <div className="flex justify-end gap-2">
        <Button size="sm" type="button" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button size="sm" variant="ok" type="submit" disabled={busy}>
          {device ? t('common.save') : t('adm.collars.create')}
        </Button>
      </div>
    </form>
  );
}
