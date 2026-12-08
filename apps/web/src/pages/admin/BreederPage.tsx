import { type FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Ban, Home, Pencil, Plus, RotateCcw, Map as MapIcon } from 'lucide-react';
import {
  formatDate,
  formatSenegalPhone,
  formatTime,
  LANGUAGES,
  SENEGAL_REGIONS,
} from '@xellou/shared';
import { Button, ButtonLink } from '../../components/Button';
import {
  AdminField,
  AdminHeader,
  adminInput,
  Modal,
  Pill,
  StateMini,
} from '../../components/AdminUi';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useAuth } from '../../auth/AuthProvider';
import { api, ApiError } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { canEdit, type BreederDetail } from '../../lib/admin';
import { errorMessage, type AnimalSummary, type Page } from '../../lib/herd';

function FarmAnimals({ farmId }: { farmId: string }) {
  const { t } = useTranslation();
  const { data, error, reload } = useApi<Page<AnimalSummary>>(
    `/animals?farmId=${farmId}&limit=200`,
  );
  if (!data) return error ? <LoadError error={error} onRetry={reload} /> : <Skeleton rows={1} />;
  if (!data.items.length) return <p className="m-0 text-ink-2">{t('adm.breeders.noAnimals')}</p>;
  return (
    <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 xl:grid-cols-3">
      {data.items.map((a) => (
        <li key={a.id}>
          <Link
            to={`/admin/animaux/${a.id}`}
            className="flex items-center gap-3 rounded-xl border border-line p-2.5 hover:bg-canvas"
          >
            <AnimalPhoto
              species={a.species}
              status={a.status}
              size={48}
              name={a.name}
              photoUrl={a.photoUrl}
              collar={a.collar?.serial}
              stolen={a.lifeStatus === 'stolen'}
            />
            <div className="min-w-0">
              <b className="block truncate">{a.name}</b>
              <span className="text-sm text-muted">
                {t(`species.${a.species}`)} · {a.breed}
              </span>
            </div>
            <span className="ml-auto">
              {a.lifeStatus === 'stolen' ? (
                <Pill tone="alert">{t('life.stolen', { context: a.sex })}</Pill>
              ) : (
                <StateMini status={a.status} noCollar={!a.collar} />
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Équipe : fiche d'un éleveur (informations, exploitations, bêtes, suspension). */
export function BreederPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data: b, error, loading, reload, setData } = useApi<BreederDetail>(`/breeders/${id}`);
  const [modal, setModal] = useState<'edit' | 'farm' | 'suspend' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const editable = canEdit(user);

  if (!b) {
    return loading ? <Skeleton rows={3} /> : <LoadError error={error} onRetry={reload} />;
  }

  async function send(path: string, method: 'PATCH' | 'POST', body: unknown) {
    setBusy(true);
    setFailure(null);
    setFieldErrors({});
    try {
      setData(await api<BreederDetail>(path, { method, body }));
      setModal(null);
    } catch (e) {
      setFailure(errorMessage(t, e));
      if (e instanceof ApiError && e.errors)
        setFieldErrors(Object.fromEntries(e.errors.map((x) => [x.field, x.message])));
      if (e instanceof ApiError && e.code === 'phone_taken')
        setFieldErrors({ phone: t('errors.phone_taken') });
    } finally {
      setBusy(false);
    }
  }

  function submitEdit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    void send(`/breeders/${b!.id}`, 'PATCH', {
      fullName: f.get('fullName'),
      phone: f.get('phone'),
      language: f.get('language'),
    });
  }

  function submitFarm(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    void send(`/breeders/${b!.id}/farms`, 'POST', {
      name: f.get('name'),
      region: f.get('region'),
      commune: f.get('commune') || null,
    });
  }

  const close = () => {
    setModal(null);
    setFailure(null);
    setFieldErrors({});
  };

  return (
    <>
      <AdminHeader
        back={{ to: '/admin/eleveurs', label: t('adm.breeders.back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {b.fullName}
            <Pill tone={b.status === 'active' ? 'ok' : 'alert'}>
              {t(`adm.breeders.${b.status}`)}
            </Pill>
          </span>
        }
      >
        {editable && (
          <>
            <Button size="sm" onClick={() => setModal('edit')}>
              <Pencil aria-hidden />
              {t('adm.breeders.edit')}
            </Button>
            {b.status === 'active' ? (
              <Button size="sm" variant="dangerOutline" onClick={() => setModal('suspend')}>
                <Ban aria-hidden />
                {t('adm.breeders.suspend')}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ok"
                disabled={busy}
                onClick={() => void send(`/breeders/${b.id}`, 'PATCH', { status: 'active' })}
              >
                <RotateCcw aria-hidden />
                {t('adm.breeders.reactivate')}
              </Button>
            )}
          </>
        )}
      </AdminHeader>

      {failure && !modal && (
        <div className="mb-4">
          <Notice tone="error">{failure}</Notice>
        </div>
      )}

      <section className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [t('adm.breeders.phone'), b.phone ? `+221 ${formatSenegalPhone(b.phone)}` : '—'],
          [
            t('adm.breeders.language'),
            LANGUAGES.find((l) => l.code === b.language)?.name ?? b.language,
          ],
          [t('adm.breeders.since'), formatDate(new Date(b.createdAt))],
          [
            t('adm.breeders.lastSeen'),
            b.lastSeenAt
              ? `${formatDate(new Date(b.lastSeenAt))} ${formatTime(new Date(b.lastSeenAt))}`
              : t('adm.breeders.never'),
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <span className="block text-sm text-muted">{label}</span>
            <b className="tabular-nums">{value}</b>
          </div>
        ))}
      </section>

      <div className="mt-7 mb-3 flex flex-wrap items-center gap-3">
        <h2 className="font-display text-xl font-bold">{t('adm.breeders.farms')}</h2>
        {editable && (
          <Button size="sm" className="ml-auto" onClick={() => setModal('farm')}>
            <Plus aria-hidden />
            {t('adm.breeders.addFarm')}
          </Button>
        )}
      </div>
      <div className="grid gap-4">
        {b.farms.map((f) => (
          <section key={f.id} className="card grid gap-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid flex-none place-items-center text-ok">
                <Home className="size-5" aria-hidden />
              </span>
              <div>
                <b className="block text-lg">{f.name}</b>
                <span className="text-sm text-muted">
                  {[f.commune, f.region].filter(Boolean).join(' · ')} · {t('adm.breeders.animals')}{' '}
                  : {f.animalCount}
                </span>
              </div>
              <span className="ml-auto">
                {f.paidUntil ? (
                  <Pill tone="info">
                    {t('adm.breeders.paidUntil', { date: formatDate(new Date(f.paidUntil)) })}
                  </Pill>
                ) : (
                  <Pill tone="off">{t('adm.breeders.noSub')}</Pill>
                )}
              </span>
              <ButtonLink size="sm" to={`/admin/fermes/${f.id}/carte`}>
                <MapIcon aria-hidden />
                {t('adm.map.open')}
              </ButtonLink>
              {editable && (
                <ButtonLink size="sm" to={`/admin/animaux/nouveau?ferme=${f.id}`}>
                  <Plus aria-hidden />
                  {t('adm.breeders.addAnimal')}
                </ButtonLink>
              )}
            </div>
            <FarmAnimals farmId={f.id} />
          </section>
        ))}
      </div>

      {modal === 'edit' && (
        <Modal title={t('adm.breeders.edit')} onClose={close}>
          <form onSubmit={submitEdit} className="grid gap-4">
            <AdminField label={t('adm.breeders.fullName')} error={fieldErrors.fullName}>
              <input name="fullName" className={adminInput} defaultValue={b.fullName} required />
            </AdminField>
            <AdminField label={t('adm.breeders.phone')} error={fieldErrors.phone}>
              <input
                name="phone"
                className={adminInput}
                defaultValue={b.phone ? formatSenegalPhone(b.phone) : ''}
                inputMode="tel"
                required
              />
            </AdminField>
            <AdminField label={t('adm.breeders.language')}>
              <select name="language" className={adminInput} defaultValue={b.language}>
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </AdminField>
            {failure && <Notice tone="error">{failure}</Notice>}
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" type="submit" variant="primary" disabled={busy}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'farm' && (
        <Modal title={t('adm.breeders.addFarm')} onClose={close}>
          <form onSubmit={submitFarm} className="grid gap-4">
            <AdminField label={t('adm.breeders.farmName')} error={fieldErrors.name}>
              <input name="name" className={adminInput} required autoFocus />
            </AdminField>
            <div className="grid gap-4 sm:grid-cols-2">
              <AdminField label={t('adm.breeders.region')}>
                <select
                  name="region"
                  className={adminInput}
                  defaultValue={b.farms[0]?.region ?? 'Thiès'}
                >
                  {SENEGAL_REGIONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </AdminField>
              <AdminField label={t('adm.breeders.commune')}>
                <input name="commune" className={adminInput} />
              </AdminField>
            </div>
            {failure && <Notice tone="error">{failure}</Notice>}
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" type="submit" variant="primary" disabled={busy}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'suspend' && (
        <Modal title={t('adm.breeders.suspend')} onClose={close}>
          <div className="grid gap-4">
            <p className="m-0">{t('adm.breeders.suspendConfirm')}</p>
            {failure && <Notice tone="error">{failure}</Notice>}
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={close}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => void send(`/breeders/${b.id}`, 'PATCH', { status: 'suspended' })}
              >
                <Ban aria-hidden />
                {t('adm.breeders.suspend')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
