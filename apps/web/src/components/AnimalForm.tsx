import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Save } from 'lucide-react';
import { BREEDS, SEXES, SPECIES, type Sex, type Species } from '@xellou/shared';
import { Button } from './Button';
import { Notice } from './Notice';
import { SpeciesTile } from './AnimalPhoto';
import { ApiError } from '../lib/api';
import { errorMessage, type AnimalDetail, type AnimalSummary } from '../lib/herd';

export interface AnimalBody {
  farmId?: string;
  name: string;
  species: Species;
  breed: string;
  sex: Sex;
  birthDate: string | null;
  rfid: string | null;
  valueFcfa: number | null;
  weightKg: number | null;
  damId: string | null;
  sireId: string | null;
}

const input =
  'h-14 w-full rounded-2xl border-2 border-line bg-white px-4 text-lg outline-none focus:border-emerald focus:ring-4 focus:ring-emerald/15 aria-[invalid=true]:border-alert';

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="grid gap-2 font-bold">
      <span className="text-lg">{label}</span>
      {children}
      {error && <span className="text-base font-bold text-alert">{error}</span>}
    </label>
  );
}

/** Grand bouton à choix unique (espèce, sexe, race). */
function Choice({
  on,
  onClick,
  children,
  className = '',
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`relative flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 text-lg font-bold ${
        on ? 'border-emerald bg-ok-soft text-forest' : 'border-line bg-surface text-ink-2'
      } ${className}`}
    >
      {children}
      {on && <Check className="ml-auto size-6 text-emerald" aria-hidden />}
    </button>
  );
}

/**
 * Formulaire d'une bête (ajout ou modification), commun à l'éleveur et à l'équipe.
 * KISS : l'espèce et le sexe en grandes tuiles, la race proposée en boutons,
 * les informations facultatives repliées.
 */
export function AnimalForm({
  initial,
  herd,
  farms,
  onSubmit,
  onCancel,
}: {
  initial?: AnimalDetail;
  /** Bêtes de la ferme, pour choisir la mère et le père. */
  herd: AnimalSummary[];
  /** Plusieurs exploitations : on choisit laquelle (ajout seulement). */
  farms?: { id: string; name: string }[];
  onSubmit: (body: AnimalBody) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [species, setSpecies] = useState<Species | null>(initial?.species ?? null);
  const [sex, setSex] = useState<Sex | null>(initial?.sex ?? null);
  const [name, setName] = useState(initial?.name ?? '');
  const [breed, setBreed] = useState(initial?.breed ?? '');
  const [birthDate, setBirthDate] = useState(initial?.birthDate?.slice(0, 10) ?? '');
  const [rfid, setRfid] = useState(initial?.rfid ?? '');
  const [value, setValue] = useState(initial?.valueFcfa?.toString() ?? '');
  const [weight, setWeight] = useState(initial?.weightKg?.toString() ?? '');
  const [damId, setDamId] = useState(initial?.dam?.id ?? '');
  const [sireId, setSireId] = useState(initial?.sire?.id ?? '');
  const [farmId, setFarmId] = useState(farms?.[0]?.id ?? '');
  const [more, setMore] = useState(
    !!(initial?.rfid || initial?.valueFcfa || initial?.weightKg || initial?.dam || initial?.sire),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const breeds = species ? BREEDS[species] : [];
  const customBreed = !!breed && !breeds.includes(breed);
  const [otherBreed, setOtherBreed] = useState(customBreed);
  const parents = (s: Sex) =>
    herd.filter(
      (a) =>
        a.sex === s &&
        a.species === species &&
        a.id !== initial?.id &&
        (!farmId || !farms || a.farmId === farmId),
    );
  const today = new Date().toISOString().slice(0, 10);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e: Record<string, string> = {};
    if (!species) e.species = t('form.species');
    if (!sex) e.sex = t('form.sex');
    if (!name.trim()) e.name = t('form.nameRequired');
    if (!breed.trim()) e.breed = t('form.breedRequired');
    if (rfid.trim() && !/^\d{15}$/.test(rfid.trim())) e.rfid = t('form.rfidInvalid');
    setErrors(e);
    setFailure(null);
    if (Object.keys(e).length) {
      if (e.rfid) setMore(true);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        ...(farms && !initial ? { farmId } : {}),
        name: name.trim(),
        species: species!,
        breed: breed.trim(),
        sex: sex!,
        birthDate: birthDate || null,
        rfid: rfid.trim() || null,
        valueFcfa: value ? Math.round(Number(value)) : null,
        weightKg: weight ? Number(weight.replace(',', '.')) : null,
        damId: damId || null,
        sireId: sireId || null,
      });
    } catch (err) {
      setFailure(errorMessage(t, err));
      if (err instanceof ApiError && err.errors) {
        setErrors(Object.fromEntries(err.errors.map((x) => [x.field, x.message])));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6" noValidate>
      {farms && farms.length > 1 && !initial && (
        <Field label={t('form.farm')}>
          <select className={input} value={farmId} onChange={(e) => setFarmId(e.target.value)}>
            {farms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-lg font-bold">{t('form.species')}</legend>
        <div className="grid grid-cols-3 gap-3">
          {SPECIES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={species === s}
              onClick={() => {
                setSpecies(s);
                if (!otherBreed && !BREEDS[s].includes(breed)) setBreed('');
              }}
              className={`grid justify-items-center gap-2 rounded-2xl border-2 p-3 text-lg font-bold ${
                species === s ? 'border-emerald bg-ok-soft text-forest' : 'border-line bg-surface'
              }`}
            >
              <SpeciesTile species={s} size={64} />
              {t(`species.${s}`)}
            </button>
          ))}
        </div>
        {errors.species && <span className="font-bold text-alert">{errors.species}</span>}
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-lg font-bold">{t('form.sex')}</legend>
        <div className="grid grid-cols-2 gap-3">
          {SEXES.map((s) => (
            <Choice key={s} on={sex === s} onClick={() => setSex(s)}>
              <span className="text-2xl" aria-hidden>
                {s === 'female' ? '♀' : '♂'}
              </span>
              {t(`sex.${s}`)}
            </Choice>
          ))}
        </div>
        {errors.sex && <span className="font-bold text-alert">{errors.sex}</span>}
      </fieldset>

      <Field label={t('form.name')} error={errors.name}>
        <input
          className={input}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!errors.name}
          autoComplete="off"
        />
      </Field>

      {species && (
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-lg font-bold">{t('form.breed')}</legend>
          <div className="flex flex-wrap gap-2.5">
            {breeds.map((b) => (
              <Choice
                key={b}
                on={!otherBreed && breed === b}
                onClick={() => {
                  setOtherBreed(false);
                  setBreed(b);
                }}
              >
                {b}
              </Choice>
            ))}
            <Choice
              on={otherBreed}
              onClick={() => {
                setOtherBreed(true);
                if (breeds.includes(breed)) setBreed('');
              }}
            >
              {t('form.otherBreed')}
            </Choice>
          </div>
          {otherBreed && (
            <input
              className={input}
              value={breed}
              maxLength={60}
              onChange={(e) => setBreed(e.target.value)}
              aria-label={t('form.otherBreed')}
              aria-invalid={!!errors.breed}
              autoFocus
            />
          )}
          {errors.breed && <span className="font-bold text-alert">{errors.breed}</span>}
        </fieldset>
      )}

      <Field label={t('form.birth')} error={errors.birthDate}>
        <input
          type="date"
          className={input}
          value={birthDate}
          max={today}
          onChange={(e) => setBirthDate(e.target.value)}
        />
      </Field>

      <div className="rounded-2xl border-2 border-line bg-surface">
        <button
          type="button"
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-lg font-bold"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
        >
          {t('form.more')}
          <ChevronDown
            className={`ml-auto size-6 transition-transform ${more ? 'rotate-180' : ''}`}
            aria-hidden
          />
        </button>
        {more && (
          <div className="grid gap-5 border-t-2 border-line p-4 md:grid-cols-2">
            <Field label={t('form.rfid')} error={errors.rfid}>
              <input
                className={input}
                inputMode="numeric"
                value={rfid}
                maxLength={15}
                onChange={(e) => setRfid(e.target.value.replace(/\D/g, ''))}
                aria-invalid={!!errors.rfid}
              />
            </Field>
            <Field label={t('form.value')} error={errors.valueFcfa}>
              <input
                className={input}
                inputMode="numeric"
                value={value}
                onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Field label={t('form.weight')} error={errors.weightKg}>
              <input
                className={input}
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value.replace(/[^\d.,]/g, ''))}
              />
            </Field>
            <span className="hidden md:block" />
            <Field label={t('form.mother')} error={errors.damId}>
              <select className={input} value={damId} onChange={(e) => setDamId(e.target.value)}>
                <option value="">{t('form.none')}</option>
                {parents('female').map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('form.father')} error={errors.sireId}>
              <select className={input} value={sireId} onChange={(e) => setSireId(e.target.value)}>
                <option value="">{t('form.none')}</option>
                {parents('male').map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>

      {failure && <Notice tone="error">{failure}</Notice>}

      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <Button type="submit" variant="ok" size="xl" disabled={busy}>
          <Save aria-hidden />
          {busy ? t('form.saving') : t('form.save')}
        </Button>
        <Button size="xl" onClick={onCancel} disabled={busy}>
          {t('form.cancel')}
        </Button>
      </div>
    </form>
  );
}
