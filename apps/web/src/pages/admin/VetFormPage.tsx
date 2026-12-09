import { type FormEvent, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  MapPin,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { formatSenegalPhone, VET_RULES, type LatLng, type VetSlot } from '@xellou/shared';
import { AdminField, AdminHeader, adminInput, Pill } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { LazyPlacesMap, type MapPlace } from '../../components/map/LazyFarmMap';
import { useAuth } from '../../auth/AuthProvider';
import { api, ApiError } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { canEdit } from '../../lib/admin';
import { errorMessage } from '../../lib/herd';
import type { Vet } from '../../lib/vets';

const LANGS = ['wo', 'ff', 'srr', 'fr'] as const;
/** Lundi d'abord (usage au Sénégal) ; 0 = dimanche comme l'API. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** Champ sans largeur imposée (pour les lignes d'horaires). */
const inline = adminInput.replace('w-full ', '');

type Slot = { weekday: number; opens: string; closes: string };

export function VetFormPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { data, error, loading, reload } = useApi<Vet & { contacts: number }>(id ? `/vets/${id}` : null);
  const back = { to: '/admin/veterinaires', label: t('adm.vets.title') };

  if (id && !data) {
    return (
      <>
        <AdminHeader title={t('adm.vets.title')} back={back} />
        {loading ? <Skeleton rows={5} /> : <LoadError error={error} onRetry={reload} />}
      </>
    );
  }
  return <VetForm key={data?.id ?? 'new'} vet={data ?? undefined} />;
}

function VetForm({ vet }: { vet?: Vet & { contacts: number } }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const editor = canEdit(user);
  const [fullName, setFullName] = useState(vet?.fullName ?? 'Dr ');
  const [clinic, setClinic] = useState(vet?.clinic ?? '');
  const [specialty, setSpecialty] = useState(vet?.specialty ?? '');
  const [phone, setPhone] = useState(vet ? formatSenegalPhone(vet.phone) : '');
  const [whatsapp, setWhatsapp] = useState(vet?.whatsapp ? formatSenegalPhone(vet.whatsapp) : '');
  const [location, setLocation] = useState<LatLng | null>(vet?.location ?? null);
  const [coverageKm, setCoverageKm] = useState(String(vet?.coverageKm ?? VET_RULES.defaultCoverageKm));
  const [languages, setLanguages] = useState<string[]>(vet?.languages ?? ['wo', 'fr']);
  const [rating, setRating] = useState(vet?.rating != null ? String(vet.rating).replace('.', ',') : '');
  const [responseMin, setResponseMin] = useState(vet?.responseMin != null ? String(vet.responseMin) : '');
  const [feeFcfa, setFeeFcfa] = useState(vet?.feeFcfa != null ? String(vet.feeFcfa) : '');
  const [nightDuty, setNightDuty] = useState(vet?.nightDuty ?? false);
  const [isPartner, setIsPartner] = useState(vet?.isPartner ?? true);
  const [slots, setSlots] = useState<Slot[]>(
    vet?.schedules.map((s: VetSlot) => ({ ...s })) ??
      [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opens: '08:00', closes: '18:00' })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Une modification après l'enregistrement efface « Enregistré ».
  const fields = [fullName, clinic, phone, location, slots, isPartner];
  const [savedFields, setSavedFields] = useState(fields);
  if (fields.some((v, i) => !Object.is(v, savedFields[i]))) {
    setSavedFields(fields);
    if (saved) setSaved(false);
  }

  const radius = Number(coverageKm);
  const places = useMemo<MapPlace[]>(
    () =>
      location
        ? [
            {
              id: 'draft',
              label: fullName.trim() || t('adm.vets.clinicHere'),
              position: location,
              tone: 'draft',
              radiusKm: radius > 0 && radius <= VET_RULES.maxCoverageKm ? radius : undefined,
            },
          ]
        : [],
    [location, radius, fullName, t],
  );

  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.').replace(/\s/g, '')));

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!editor) return;
    setBusy(true);
    setFailure(null);
    setErrors({});
    const body = {
      fullName,
      clinic,
      specialty: specialty.trim() || null,
      phone,
      whatsapp: whatsapp.trim() || null,
      location,
      coverageKm: Number(coverageKm),
      languages,
      rating: num(rating),
      responseMin: num(responseMin),
      feeFcfa: num(feeFcfa),
      nightDuty,
      isPartner,
      schedules: slots,
    };
    try {
      const out = vet
        ? await api<Vet>(`/vets/${vet.id}`, { method: 'PATCH', body })
        : await api<Vet>('/vets', { method: 'POST', body });
      if (vet) setSaved(true);
      else void navigate(`/admin/veterinaires/${out.id}`, { replace: true });
    } catch (e) {
      setFailure(errorMessage(t, e));
      if (e instanceof ApiError && e.errors) {
        setErrors(Object.fromEntries(e.errors.map((x) => [x.field.replace(/\.(lat|lng)$/, ''), x.message])));
      }
    } finally {
      setBusy(false);
    }
  }

  const setSlot = (i: number, patch: Partial<Slot>) =>
    setSlots((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const slotError = (i: number) => errors[`schedules.${i}.closes`] ?? errors[`schedules.${i}.opens`];
  const opt = ` (${t('adm.collars.optional')})`;

  return (
    <>
      <AdminHeader
        title={vet ? vet.fullName : t('adm.vets.add')}
        back={{ to: '/admin/veterinaires', label: t('adm.vets.title') }}
      >
        {vet && (
          <span className="text-sm text-muted">{t('adm.vets.contacts', { count: vet.contacts })}</span>
        )}
      </AdminHeader>

      {!editor && (
        <div className="mb-4">
          <Notice tone="info">{t('adm.vets.readOnly')}</Notice>
        </div>
      )}

      <form onSubmit={submit} noValidate>
        <fieldset disabled={!editor} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid gap-5">
            <section className="card grid gap-4 p-5 sm:grid-cols-2">
              <AdminField label={t('adm.vets.fullName')} error={errors.fullName}>
                <input className={adminInput} value={fullName} onChange={(e) => setFullName(e.target.value)} aria-invalid={!!errors.fullName} />
              </AdminField>
              <AdminField label={t('adm.vets.clinic')} error={errors.clinic}>
                <input className={adminInput} value={clinic} onChange={(e) => setClinic(e.target.value)} aria-invalid={!!errors.clinic} />
              </AdminField>
              <AdminField label={t('adm.vets.specialty') + opt} error={errors.specialty}>
                <input className={adminInput} value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
              </AdminField>
              <AdminField label={t('adm.vets.fee') + opt} error={errors.feeFcfa}>
                <input className={adminInput} inputMode="numeric" value={feeFcfa} onChange={(e) => setFeeFcfa(e.target.value)} aria-invalid={!!errors.feeFcfa} />
              </AdminField>
              <AdminField label={t('adm.vets.phone')} error={errors.phone}>
                <input className={`${adminInput} tabular-nums`} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!errors.phone} placeholder="77 123 45 67" />
              </AdminField>
              <AdminField label={t('adm.vets.whatsapp') + opt} error={errors.whatsapp}>
                <input className={`${adminInput} tabular-nums`} inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} aria-invalid={!!errors.whatsapp} />
              </AdminField>
              <AdminField label={t('adm.vets.rating') + opt} error={errors.rating}>
                <input className={adminInput} inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} aria-invalid={!!errors.rating} placeholder="4,5" />
              </AdminField>
              <AdminField label={t('adm.vets.responseMin') + opt} error={errors.responseMin}>
                <input className={adminInput} inputMode="numeric" value={responseMin} onChange={(e) => setResponseMin(e.target.value)} aria-invalid={!!errors.responseMin} />
              </AdminField>

              <div className="grid gap-1.5 sm:col-span-2">
                <span className="text-sm font-bold">{t('adm.vets.languages')}</span>
                <div className="flex flex-wrap gap-2">
                  {LANGS.map((l) => (
                    <label key={l} className="inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-line px-3 font-bold has-checked:border-emerald has-checked:bg-ok-soft">
                      <input
                        type="checkbox"
                        className="size-5 accent-emerald"
                        checked={languages.includes(l)}
                        onChange={(e) => setLanguages((ls) => (e.target.checked ? [...ls, l] : ls.filter((x) => x !== l)))}
                      />
                      {t(`vets.lang.${l}`)}
                    </label>
                  ))}
                </div>
                {errors.languages && <span className="text-sm text-alert">{errors.languages}</span>}
              </div>

              <label className="inline-flex min-h-11 items-center gap-3 font-bold">
                <input type="checkbox" className="size-5 accent-emerald" checked={nightDuty} onChange={(e) => setNightDuty(e.target.checked)} />
                {t('adm.vets.nightDutyField')}
              </label>
              <label className="inline-flex min-h-11 items-center gap-3 font-bold">
                <input type="checkbox" className="size-5 accent-emerald" checked={isPartner} onChange={(e) => setIsPartner(e.target.checked)} />
                {t('adm.vets.partnerField')}
                {!isPartner && <Pill tone="off">{t('adm.vets.inactive')}</Pill>}
              </label>
            </section>

            <section className="card grid gap-3 p-5">
              <h2 className="font-display text-lg font-bold">{t('adm.vets.hours')}</h2>
              <p className="m-0 text-sm text-muted">{t('adm.vets.hoursHint')}</p>
              <ul className="grid gap-2">
                {slots
                  .map((s, i) => ({ s, i }))
                  .sort((a, b) => WEEK.indexOf(a.s.weekday) - WEEK.indexOf(b.s.weekday) || a.s.opens.localeCompare(b.s.opens))
                  .map(({ s, i }) => (
                    <li key={i} className="grid gap-1">
                      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(7rem,1fr)_8rem_auto_8rem_auto]">
                        <select
                          className={`${inline} col-span-3 w-full sm:col-span-1`}
                          value={s.weekday}
                          onChange={(e) => setSlot(i, { weekday: Number(e.target.value) })}
                          aria-label={t('adm.vets.day')}
                        >
                          {WEEK.map((d) => (
                            <option key={d} value={d}>
                              {t(`vets.weekday.${d}`)}
                            </option>
                          ))}
                        </select>
                        <input type="time" className={`${inline} w-full min-w-0`} value={s.opens} onChange={(e) => setSlot(i, { opens: e.target.value })} aria-label={t('adm.vets.opens')} />
                        <ArrowRight aria-hidden className="hidden size-5 flex-none text-muted sm:block" />
                        <input type="time" className={`${inline} w-full min-w-0`} value={s.closes} onChange={(e) => setSlot(i, { closes: e.target.value })} aria-label={t('adm.vets.closes')} aria-invalid={!!slotError(i)} />
                        <Button size="sm" variant="dangerOutline" onClick={() => setSlots((x) => x.filter((_, j) => j !== i))} aria-label={t('adm.vets.removeSlot')}>
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                      {slotError(i) && <span className="text-sm text-alert">{slotError(i)}</span>}
                    </li>
                  ))}
              </ul>
              {slots.length === 0 && <p className="m-0 text-ink-2">{t('adm.vets.noHours')}</p>}
              <Button
                size="sm"
                className="w-fit"
                onClick={() => {
                  const last = slots[slots.length - 1];
                  const next = last ? WEEK[(WEEK.indexOf(last.weekday) + 1) % 7]! : 1;
                  setSlots((x) => [...x, { weekday: next, opens: last?.opens ?? '08:00', closes: last?.closes ?? '18:00' }]);
                }}
                disabled={slots.length >= 21}
              >
                <Plus aria-hidden />
                {t('adm.vets.addSlot')}
              </Button>
            </section>
          </div>

          <section className="card grid gap-3 p-5 xl:sticky xl:top-4">
            <h2 className="font-display text-lg font-bold">{t('adm.vets.place')}</h2>
            <p className="m-0 flex items-center gap-2 text-sm text-muted">
              <MapPin className="size-4" aria-hidden />
              {location ? t('adm.vets.placeSet') : t('adm.vets.placeHint')}
            </p>
            <LazyPlacesMap
              places={places}
              onMapClick={editor ? setLocation : undefined}
              label={t('adm.vets.place')}
              className="h-[400px] rounded-lg"
            />
            {errors.location && <span className="text-sm text-alert">{errors.location}</span>}
            <AdminField label={t('adm.vets.coverage')} error={errors.coverageKm}>
              <input
                className={`${inline} w-32`}
                inputMode="numeric"
                value={coverageKm}
                onChange={(e) => setCoverageKm(e.target.value)}
                aria-invalid={!!errors.coverageKm}
              />
            </AdminField>
          </section>
        </fieldset>

        {editor && (
          <div className="mt-5 grid gap-3">
            {failure && <Notice tone="error">{failure}</Notice>}
            {saved && <Notice tone="success">{t('adm.vets.saved')}</Notice>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="primary" disabled={busy}>
                <Save aria-hidden />
                {vet ? t('adm.vets.save') : t('adm.vets.create')}
              </Button>
              <Button onClick={() => void navigate('/admin/veterinaires')}>{t('adm.vets.cancel')}</Button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}
