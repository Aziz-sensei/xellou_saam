import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Pencil, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  ageInMonths,
  formatDate,
  formatFcfa,
  formatSenegalPhone,
  formatTime,
} from '@xellou/shared';
import { Button, ButtonLink } from '../../components/Button';
import { AdminHeader, Modal, Pill } from '../../components/AdminUi';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { AnimalStatePill } from '../../components/Status';
import { HealthLog } from '../../components/HealthLog';
import { HealthCharts } from '../../components/HealthCharts';
import { isAway, placeText } from '../../lib/geo';
import { PhotoButton } from '../../components/PhotoButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { PassportCard } from '../../components/PassportCard';
import { ageText, alertText, errorMessage, type AnimalDetail } from '../../lib/herd';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

/** Équipe : passeport d'un animal, alertes, carnet, déclaration de vol. */
export function AnimalAdminPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { data: a, error, loading, reload, setData } = useApi<AnimalDetail>(`/animals/${id}`);
  useDocumentTitle(a?.name);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (!a) return loading ? <Skeleton rows={3} /> : <LoadError error={error} onRetry={reload} />;

  async function setLife(action: 'stolen' | 'recovered') {
    setBusy(true);
    setFailure(null);
    try {
      setData(await api<AnimalDetail>(`/animals/${id}/${action}`, { method: 'POST' }));
      setConfirm(false);
    } catch (e) {
      setFailure(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  const stolen = a.lifeStatus === 'stolen';
  const age = ageText(t, ageInMonths(a.birthDate ? new Date(a.birthDate) : null, new Date()));
  const rows: [string, React.ReactNode][] = [
    [t('animal.rfid'), a.rfid ?? t('animal.noRfid')],
    [
      t('animal.born'),
      a.birthDate
        ? `${formatDate(new Date(a.birthDate))}${age ? ` (${age})` : ''}`
        : t('animal.unknown'),
    ],
    [t('animal.value'), a.valueFcfa !== null ? formatFcfa(a.valueFcfa) : '—'],
    [t('animal.weight'), a.weightKg !== null ? `${String(a.weightKg).replace('.', ',')} kg` : '—'],
    [t('animal.mother'), a.dam?.name ?? '—'],
    [t('animal.father'), a.sire?.name ?? '—'],
    [
      t('animal.collar'),
      a.collar ? (
        <Link to={`/admin/colliers/${a.collar.id}`} className="underline underline-offset-4">
          {a.collar.serial}
          <span className="font-normal text-muted">
            {' '}
            · {a.collar.online ? t('animal.collarOn') : t('animal.collarOff')}
            {a.collar.batteryPct !== null ? ` · ${a.collar.batteryPct} %` : ''}
          </span>
        </Link>
      ) : (
        t('animal.noCollar')
      ),
    ],
    [t('adm.animals.createdAt'), formatDate(new Date(a.createdAt))],
  ];

  return (
    <>
      <AdminHeader
        back={{ to: '/admin/animaux', label: t('adm.animals.back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {a.name}
            <Pill tone={a.lifeStatus === 'active' ? 'ok' : stolen ? 'alert' : 'off'}>
              {stolen && <ShieldAlert className="size-3.5" aria-hidden />}
              {t(`life.${a.lifeStatus}`, { context: a.sex })}
            </Pill>
          </span>
        }
      >
        {a.canManage && (
          <ButtonLink size="sm" to={`/admin/animaux/${a.id}/modifier`}>
            <Pencil aria-hidden />
            {t('animal.edit')}
          </ButtonLink>
        )}
        {a.lifeStatus === 'active' && (
          <Button size="sm" variant="dangerOutline" onClick={() => setConfirm(true)}>
            <ShieldAlert aria-hidden />
            {t('adm.animals.declareStolen')}
          </Button>
        )}
        {stolen && (
          <Button size="sm" variant="ok" disabled={busy} onClick={() => void setLife('recovered')}>
            <ShieldCheck aria-hidden />
            {t('adm.animals.recovered')}
          </Button>
        )}
      </AdminHeader>

      {stolen && a.stolenAt && (
        <div className="mb-4">
          <Notice tone="error">
            {t('animal.stolenTitle', { name: a.name, context: a.sex })} —{' '}
            {t('animal.stolenSince', {
              date: formatDate(new Date(a.stolenAt)),
              time: formatTime(new Date(a.stolenAt)),
            })}
          </Notice>
        </div>
      )}
      {failure && (
        <div className="mb-4">
          <Notice tone="error">{failure}</Notice>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <section className="card grid content-start justify-items-center gap-4 p-5">
          <AnimalPhoto
            species={a.species}
            status={a.status}
            size={180}
            name={a.name}
            photoUrl={a.photoUrl}
            collar={a.collar?.serial}
            stolen={stolen}
          />
          {a.canManage && (
            <div className="w-full">
              <PhotoButton
                animalId={a.id}
                hasPhoto={!!a.photoUrl}
                size="sm"
                onDone={(photoUrl) => setData({ ...a, photoUrl })}
              />
            </div>
          )}
          <div className="text-center text-ink-2">
            {t(`species.${a.species}`)} · {a.breed} · {t(`sex.${a.sex}`)}
          </div>
          <AnimalStatePill animal={a} />
        </section>

        <div className="grid content-start gap-5">
          <section className="card p-5">
            <h2 className="mb-3 font-display text-lg font-bold">{t('adm.animals.identity')}</h2>
            <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {rows.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-muted">{k}</dt>
                  <dd className="m-0 font-bold tabular-nums">{v}</dd>
                </div>
              ))}
              <div>
                <dt className="text-sm text-muted">{t('animal.farm')}</dt>
                <dd className="m-0 font-bold">
                  <Link to={`/admin/fermes/${a.farm.id}/carte`} className="underline underline-offset-4">
                    {a.farm.name}
                  </Link>{' '}
                  <span className="font-normal text-muted">· {a.farm.region}</span>
                  {a.position && (
                    <span className={`block text-sm ${isAway(a.place) ? 'text-alert' : 'font-normal text-ink-2'}`}>
                      {placeText(t, a.place)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">{t('animal.owner')}</dt>
                <dd className="m-0 font-bold">
                  <Link
                    to={`/admin/eleveurs/${a.owner.id}`}
                    className="underline underline-offset-4"
                  >
                    {a.owner.fullName}
                  </Link>
                  {a.owner.phone && (
                    <span className="font-normal text-muted">
                      {' '}
                      · +221 {formatSenegalPhone(a.owner.phone)}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section>
            <h2 className="mb-0 font-display text-lg font-bold">{t('sale.passportTitle')}</h2>
            <PassportCard animal={a} onChange={reload} />
            {a.transfers.length > 0 && (
              <ul className="card m-0 mt-3 grid list-none divide-y divide-line p-0">
                {a.transfers.map((tr) => (
                  <li key={tr.at} className="p-3">
                    {t('animal.transfer', { from: tr.from, to: tr.to, date: formatDate(new Date(tr.at)) })}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-display text-lg font-bold">
              {t('adm.animals.openAlerts')}
            </h2>
            {a.openAlerts.length === 0 ? (
              <p className="m-0 text-ink-2">{t('adm.animals.noAlerts')}</p>
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {a.openAlerts.map((al) => {
                  const { title, detail } = alertText(t, a.name, al);
                  return (
                    <li
                      key={al.id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3"
                    >
                      <Pill
                        tone={
                          al.severity === 'critical' || al.severity === 'high'
                            ? 'alert'
                            : al.severity === 'medium'
                              ? 'watch'
                              : 'info'
                        }
                      >
                        {t(`severity.${al.severity}`)}
                      </Pill>
                      <div>
                        <b>{title}</b>
                        <div className="text-sm text-ink-2">{detail}</div>
                      </div>
                      <span className="ml-auto text-sm text-muted tabular-nums">
                        {formatDate(new Date(al.raisedAt))} {formatTime(new Date(al.raisedAt))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {a.collar && (
            <section>
              <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.curves')}</h2>
              <HealthCharts animalId={a.id} admin />
            </section>
          )}

          <section>
            <h2 className="mb-3 font-display text-lg font-bold">{t('health.title')}</h2>
            <HealthLog animalId={a.id} records={a.healthRecords} onAdded={reload} />
          </section>
        </div>
      </div>

      {confirm && (
        <Modal title={t('adm.animals.declareStolen')} onClose={() => setConfirm(false)}>
          <div className="grid gap-4">
            <p className="m-0">{t('adm.animals.confirmStolen', { name: a.name })}</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => setConfirm(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => void setLife('stolen')}
              >
                <ShieldAlert aria-hidden />
                {t('adm.animals.declareStolen')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
