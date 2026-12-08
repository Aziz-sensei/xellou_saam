import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Cake,
  Coins,
  Home,
  Map as MapIcon,
  MapPin,
  Nfc,
  Pencil,
  Phone,
  Radio,
  ShieldAlert,
  ShieldCheck,
  User,
  Users,
  Weight,
  type LucideIcon,
} from 'lucide-react';
import { ageInMonths, alertAction, formatDate, formatFcfa, formatTime } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { Button, ButtonLink } from '../../components/Button';
import { AnimalStatePill } from '../../components/Status';
import { HealthLog } from '../../components/HealthLog';
import { HealthCharts } from '../../components/HealthCharts';
import { CollarActions } from '../../components/CollarActions';
import { isAway, placeText } from '../../lib/geo';
import { timeAgo } from '../../lib/fleet';
import { PhotoButton } from '../../components/PhotoButton';
import { PassportCard } from '../../components/PassportCard';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { ageText, alertText, errorMessage, type AnimalDetail } from '../../lib/herd';

function Row({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3.5 p-4">
      <span className="grid flex-none place-items-center text-forest">
        <Icon className="size-[22px]" aria-hidden />
      </span>
      <div className="min-w-0">
        <span className="block text-sm text-muted">{label}</span>
        <b className="block text-lg break-words">{value}</b>
      </div>
    </div>
  );
}

/** Fiche d'une bête : photo, état, passeport, carnet de santé, déclaration de vol. */
export function AnimalPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const herd = useHerd();
  const { data: a, error, loading, reload, setData } = useApi<AnimalDetail>(`/animals/${id}`);
  // « Il a été volé » depuis l'écran d'alerte : la confirmation s'ouvre directement (?vol=1).
  const [params] = useSearchParams();
  const [confirm, setConfirm] = useState(params.get('vol') === '1');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const justCreated = !!(useLocation().state as { created?: boolean } | null)?.created;

  if (loading && !a) {
    return (
      <FarmerPage title={t('animals.title')}>
        <Skeleton rows={3} />
      </FarmerPage>
    );
  }
  if (!a) {
    return (
      <FarmerPage title={t('animals.title')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const stolen = a.lifeStatus === 'stolen';
  const age = ageText(t, ageInMonths(a.birthDate ? new Date(a.birthDate) : null, new Date()));
  const statusLabel = stolen
    ? t('animal.stolenTitle', { name: a.name, context: a.sex })
    : t(`status.${a.status}`);

  async function setLife(action: 'stolen' | 'recovered') {
    setBusy(true);
    setActionError(null);
    try {
      setData(await api<AnimalDetail>(`/animals/${id}/${action}`, { method: 'POST' }));
      setConfirm(false);
      herd.reload();
    } catch (e) {
      setActionError(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FarmerPage title={a.name} say={t('animal.say', { name: a.name, status: statusLabel })}>
      <Link
        to="/eleveur/betes"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-lg font-bold text-ink-2"
      >
        <ArrowLeft className="size-6" aria-hidden />
        {t('animal.back')}
      </Link>

      {stolen && (
        <section className="mb-5 grid gap-4 rounded-lg bg-alert p-5 text-white md:flex md:items-center">
          <ShieldAlert className="size-12 flex-none" aria-hidden />
          <div>
            <h2 className="font-display text-2xl font-bold">
              {t('animal.stolenTitle', { name: a.name, context: a.sex })}
            </h2>
            {a.stolenAt && (
              <p className="mt-1 text-lg opacity-90">
                {t('animal.stolenSince', {
                  date: formatDate(new Date(a.stolenAt)),
                  time: formatTime(new Date(a.stolenAt)),
                })}
              </p>
            )}
          </div>
          <Button
            size="xl"
            className="border-surface bg-surface text-ink hover:bg-line-2 md:ml-auto"
            onClick={() => void setLife('recovered')}
            disabled={busy}
          >
            <ShieldCheck aria-hidden />
            {t('animal.found', { context: a.sex })}
          </Button>
        </section>
      )}

      {justCreated && !a.photoUrl && (
        <div className="mb-4">
          <Notice tone="info">{t('form.afterCreate')}</Notice>
        </div>
      )}

      <section className="-mx-3.5 grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-4 border-y border-line bg-surface px-4 py-5 md:mx-0 md:rounded-lg md:border md:p-6">
        <div className="grid justify-items-start gap-5">
          <AnimalPhoto
            species={a.species}
            status={a.status}
            size={136}
            name={a.name}
            photoUrl={a.photoUrl}
            collar={a.collar?.serial}
            stolen={stolen}
          />
          {a.canManage && (
            <PhotoButton
              animalId={a.id}
              hasPhoto={!!a.photoUrl}
              size="sm"
              onDone={(photoUrl) => {
                setData({ ...a, photoUrl });
                herd.reload();
              }}
            />
          )}
        </div>
        <div className="grid justify-items-start gap-2">
          <h2 className="font-display text-4xl font-bold">{a.name}</h2>
          <p className="m-0 text-lg text-ink-2">
            {[t(`species.${a.species}`), a.breed, t(`sex.${a.sex}`), age]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <AnimalStatePill animal={a} />
        </div>
      </section>

      {!stolen && a.openAlerts.length > 0 && (
        <>
          <h2 className="section-title">{t('animal.alerts')}</h2>
          <div className="grid gap-3">
            {a.openAlerts.map((al) => {
              const { title, detail } = alertText(t, a.name, al);
              const action = alertAction(al.type);
              const urgent = al.severity === 'critical' || al.severity === 'high';
              return (
                <div
                  key={al.id}
                  className={`grid gap-4 rounded-b-lg border-t-[3px] p-4 md:grid-cols-[1fr_auto] md:items-center ${
                    urgent ? 'border-alert bg-alert-soft' : 'border-watch bg-watch-soft'
                  }`}
                >
                  <div>
                    <h3 className="text-xl font-bold">{title}</h3>
                    <p className="mt-0.5 text-ink-2">{detail}</p>
                  </div>
                  {action === 'callVet' && (
                    <ButtonLink to={`/eleveur/veterinaire?bete=${a.id}`} variant="ok" size="xl">
                      <Phone aria-hidden />
                      {t('actions.callVet')}
                    </ButtonLink>
                  )}
                  {action === 'locate' && (
                    <ButtonLink to={`/eleveur/carte?bete=${a.id}`} variant="danger" size="xl">
                      <MapPin aria-hidden />
                      {t('actions.locate')}
                    </ButtonLink>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {a.collar && (
        <>
          <h2 className="section-title">
            {t('collar.find', { name: a.name })}
          </h2>
          <div className="card grid gap-4 p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <MapPin className={`size-7 flex-none ${isAway(a.place) ? 'text-alert' : 'text-forest'}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <b className={`block text-xl ${isAway(a.place) ? 'text-alert' : ''}`}>{placeText(t, a.place)}</b>
                {a.position && (
                  <span className="text-ink-2">{t('place.seen', { ago: timeAgo(t, a.position.ts) })}</span>
                )}
              </div>
              <ButtonLink to={`/eleveur/carte?bete=${a.id}`} size="sm" className="w-full sm:w-auto">
                <MapIcon aria-hidden />
                {t('map.onMap')}
              </ButtonLink>
            </div>
            <CollarActions animalId={a.id} name={a.name} />
          </div>

          <h2 className="section-title">
            {t('vitals.title')}
          </h2>
          <HealthCharts animalId={a.id} />
        </>
      )}

      <h2 className="section-title">
        {t('animal.passport')}
        {a.canManage && (
          <ButtonLink
            to={`/eleveur/betes/${a.id}/modifier`}
            size="sm"
            className="ml-auto font-sans"
          >
            <Pencil aria-hidden />
            {t('animal.edit')}
          </ButtonLink>
        )}
      </h2>
      <div className="card grid grid-cols-1 divide-y divide-line sm:grid-cols-2 sm:divide-y-0 [&>*]:border-line sm:[&>*]:border-b">
        <Row icon={Nfc} label={t('animal.rfid')} value={a.rfid ?? t('animal.noRfid')} />
        <Row
          icon={Cake}
          label={t('animal.born')}
          value={
            a.birthDate
              ? `${formatDate(new Date(a.birthDate))}${age ? ` (${age})` : ''}`
              : t('animal.unknown')
          }
        />
        <Row
          icon={Radio}
          label={t('animal.collar')}
          value={
            a.collar
              ? `${a.collar.serial} · ${a.collar.online ? t('animal.collarOn') : t('animal.collarOff')}${
                  a.collar.batteryPct !== null
                    ? ` · ${t('animal.battery', { pct: a.collar.batteryPct })}`
                    : ''
                }`
              : t('animal.noCollar')
          }
        />
        <Row
          icon={Coins}
          label={t('animal.value')}
          value={a.valueFcfa !== null ? formatFcfa(a.valueFcfa) : t('animal.unknown')}
        />
        <Row
          icon={Weight}
          label={t('animal.weight')}
          value={
            a.weightKg !== null ? `${String(a.weightKg).replace('.', ',')} kg` : t('animal.unknown')
          }
        />
        <Row
          icon={Users}
          label={`${t('animal.mother')} · ${t('animal.father')}`}
          value={
            a.dam || a.sire ? `${a.dam?.name ?? '—'} · ${a.sire?.name ?? '—'}` : t('animal.unknown')
          }
        />
        <Row icon={Home} label={t('animal.farm')} value={`${a.farm.name} · ${a.farm.region}`} />
        <Row icon={User} label={t('animal.owner')} value={a.owner.fullName} />
      </div>
      <PassportCard
        animal={a}
        onChange={() => {
          reload();
          herd.reload();
        }}
      />

      {a.transfers.length > 0 && (
        <>
          <h2 className="section-title">{t('animal.history')}</h2>
          <ul className="card m-0 grid list-none divide-y divide-line p-0">
            {a.transfers.map((tr) => (
              <li key={tr.at} className="p-4 text-lg">
                {t('animal.transfer', {
                  from: tr.from,
                  to: tr.to,
                  date: formatDate(new Date(tr.at)),
                })}
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="section-title">{t('health.title')}</h2>
      <HealthLog animalId={a.id} records={a.healthRecords} onAdded={reload} />

      {!stolen && (
        <div className="mt-10 border-t-2 border-line pt-6">
          {!confirm ? (
            <Button variant="dangerOutline" size="xl" full onClick={() => setConfirm(true)}>
              <ShieldAlert aria-hidden />
              {t('animal.declare')}
            </Button>
          ) : (
            <section
              className="grid gap-4 rounded-3xl border-2 border-alert bg-alert-soft p-5"
              role="alertdialog"
              aria-labelledby="stolen-title"
              ref={(el) => {
                if (el && params.get('vol') === '1') el.scrollIntoView({ block: 'center' });
              }}
            >
              <div className="flex items-center gap-4">
                <AnimalPhoto
                  species={a.species}
                  status="alert"
                  size={72}
                  name={a.name}
                  photoUrl={a.photoUrl}
                  collar={a.collar?.serial}
                />
                <h2 id="stolen-title" className="font-display text-2xl font-bold text-alert">
                  {t('animal.confirmTitle', { name: a.name, context: a.sex })}
                </h2>
              </div>
              <p className="m-0 text-lg text-ink">{t('animal.confirmBody')}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <Button
                  variant="danger"
                  size="xl"
                  disabled={busy}
                  onClick={() => void setLife('stolen')}
                >
                  <ShieldAlert aria-hidden />
                  {t('animal.confirmYes', { context: a.sex })}
                </Button>
                <Button size="xl" disabled={busy} onClick={() => setConfirm(false)}>
                  {t('animal.confirmNo')}
                </Button>
              </div>
            </section>
          )}
        </div>
      )}
      {actionError && (
        <div className="mt-4">
          <Notice tone="error">{actionError}</Notice>
        </div>
      )}
    </FarmerPage>
  );
}
