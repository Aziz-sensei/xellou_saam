import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarClock,
  CircleCheck,
  ClipboardPlus,
  Pill,
  Plus,
  Scale,
  Stethoscope,
  Syringe,
  type LucideIcon,
} from 'lucide-react';
import { formatDate, HEALTH_RECORD_TYPES, type HealthRecordType } from '@xellou/shared';
import { Button } from './Button';
import { Notice } from './Notice';
import { api } from '../lib/api';
import { errorMessage, type HealthRecord } from '../lib/herd';

export const HEALTH_ICON: Record<HealthRecordType, LucideIcon> = {
  vaccine: Syringe,
  deworming: Pill,
  treatment: ClipboardPlus,
  weighing: Scale,
  exam: Stethoscope,
};

const input =
  'h-14 w-full rounded-lg border-2 border-field bg-surface px-4 text-lg outline-none focus:border-ink';

/** Carnet de santé : soins faits et à prévoir, ajout d'un soin en 3 choix. */
export function HealthLog({
  animalId,
  records,
  onAdded,
}: {
  animalId: string;
  records: HealthRecord[];
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<HealthRecordType>('vaccine');
  const [label, setLabel] = useState('');
  const [planned, setPlanned] = useState(false);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Heure figée à l'ouverture de l'écran (un soin « en retard » ne change pas pendant l'affichage).
  const [now] = useState(() => Date.now());
  const today = new Date().toISOString().slice(0, 10);

  async function save(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/animals/${animalId}/health-records`, {
        method: 'POST',
        body: {
          type,
          label: label.trim() || t(`health.types.${type}`),
          ...(planned ? { dueAt: date } : { doneAt: date }),
        },
      });
      setOpen(false);
      setLabel('');
      setPlanned(false);
      onAdded();
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      {records.length === 0 && !open && (
        <p className="card m-0 p-5 text-ink-2">{t('health.empty')}</p>
      )}
      {records.length > 0 && (
        <ul className="card m-0 grid list-none divide-y divide-line p-0">
          {records.map((r) => {
            const Icon = HEALTH_ICON[r.type];
            const due = !r.doneAt && r.dueAt ? new Date(r.dueAt) : null;
            const late = due !== null && due.getTime() < now;
            return (
              <li key={r.id} className="flex items-center gap-4 p-4">
                <span
                  className={`grid size-12 flex-none place-items-center rounded-lg ${
                    due
                      ? late
                        ? 'bg-alert-soft text-alert'
                        : 'bg-gold-soft text-gold'
                      : 'bg-ok-soft text-ok'
                  }`}
                >
                  <Icon className="size-6" aria-hidden />
                </span>
                <div className="min-w-0">
                  <b className="block text-lg">{r.label}</b>
                  <span className="text-ink-2">
                    {due
                      ? t('health.dueOn', { date: formatDate(due) })
                      : r.doneAt
                        ? t('health.doneOn', { date: formatDate(new Date(r.doneAt)) })
                        : ''}
                  </span>
                </div>
                {due ? (
                  <span
                    className={`ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-sm font-bold ${
                      late ? 'bg-alert-soft text-alert' : 'bg-gold-soft text-gold'
                    }`}
                  >
                    <CalendarClock className="size-4" aria-hidden />
                    {late ? t('health.late') : t('health.soon')}
                  </span>
                ) : (
                  <CircleCheck
                    className="ml-auto size-6 flex-none text-ok"
                    aria-label={t('health.done')}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!open ? (
        <Button size="md" onClick={() => setOpen(true)}>
          <Plus aria-hidden />
          {t('health.add')}
        </Button>
      ) : (
        <form onSubmit={save} className="card grid gap-5 p-4 md:p-5">
          <fieldset className="grid gap-2.5">
            <legend className="mb-2 text-lg font-bold">{t('health.what')}</legend>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {HEALTH_RECORD_TYPES.map((ty) => {
                const Icon = HEALTH_ICON[ty];
                const on = ty === type;
                return (
                  <button
                    key={ty}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setType(ty)}
                    className={`grid min-h-20 justify-items-center gap-1 rounded-lg border-2 p-2.5 text-base font-bold ${
                      on
                        ? 'border-emerald bg-ok-soft text-nuit'
                        : 'border-line bg-surface text-ink-2'
                    }`}
                  >
                    <Icon className="size-7" aria-hidden />
                    {t(`health.types.${ty}`)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="grid gap-2 text-lg font-bold">
            {t('health.label')}
            <input
              className={input}
              value={label}
              maxLength={80}
              placeholder={t(`health.types.${type}`)}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <fieldset className="grid gap-2.5">
            <legend className="mb-2 text-lg font-bold">{t('health.when')}</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {[false, true].map((p) => (
                <button
                  key={String(p)}
                  type="button"
                  aria-pressed={planned === p}
                  onClick={() => {
                    setPlanned(p);
                    if (!p && date > today) setDate(today);
                  }}
                  className={`min-h-14 rounded-lg border-2 px-3 text-lg font-bold ${
                    planned === p
                      ? 'border-emerald bg-ok-soft text-nuit'
                      : 'border-line bg-surface text-ink-2'
                  }`}
                >
                  {p ? t('health.planned') : t('health.done')}
                </button>
              ))}
            </div>
            <input
              type="date"
              className={input}
              value={date}
              max={planned ? undefined : today}
              min={planned ? today : undefined}
              onChange={(e) => setDate(e.target.value)}
              aria-label={t('health.date')}
              required
            />
          </fieldset>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Button type="submit" variant="ok" size="md" disabled={busy || !date}>
              {t('health.save')}
            </Button>
            <Button size="md" onClick={() => setOpen(false)} disabled={busy}>
              {t('health.cancel')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
