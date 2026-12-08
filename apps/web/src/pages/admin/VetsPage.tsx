import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Clock, Moon, Pencil, Plus, Search, Star } from 'lucide-react';
import { formatSenegalPhone } from '@xellou/shared';
import { adminSelect, AdminHeader, Pill } from '../../components/AdminUi';
import { buttonClass } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { LazyPlacesMap, type MapPlace } from '../../components/map/LazyFarmMap';
import { useAuth } from '../../auth/AuthProvider';
import { useApi } from '../../lib/useApi';
import { canEdit, useDebounced } from '../../lib/admin';
import { availabilityText, initials, languagesText, type Vet, type VetDirectory } from '../../lib/vets';

/** Équipe : annuaire des vétérinaires (écran A7) — disponibilité du moment et zones couvertes. */
export function VetsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const editor = canEdit(user);
  const [q, setQ] = useState('');
  const [partner, setPartner] = useState<'' | 'yes' | 'no'>('');
  const [selected, setSelected] = useState<string | null>(null);
  const query = useDebounced(q.trim());
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (partner) params.set('partner', partner);
  const { data, error, loading, reload } = useApi<VetDirectory>(`/vets${params.size ? `?${params}` : ''}`);

  const places = useMemo<MapPlace[]>(
    () =>
      (data?.items ?? []).map((v) => ({
        id: v.id,
        label: v.fullName,
        position: v.location,
        tone: v.isPartner ? 'vet' : 'off',
        radiusKm: v.coverageKm,
      })),
    [data],
  );

  const status = (v: Vet) =>
    v.availability.state === 'open' ? (
      <Pill tone="ok">
        <CircleCheck className="size-3.5" aria-hidden />
        {availabilityText(t, v.availability)}
      </Pill>
    ) : v.availability.state === 'on_duty' ? (
      <Pill tone="info">
        <Moon className="size-3.5" aria-hidden />
        {availabilityText(t, v.availability)}
      </Pill>
    ) : (
      <Pill tone="off">
        <Clock className="size-3.5" aria-hidden />
        {availabilityText(t, v.availability)}
      </Pill>
    );

  return (
    <>
      <AdminHeader title={t('adm.vets.title')}>
        {data && (
          <span className="text-sm text-muted">
            {t('adm.vets.summary', { count: data.partners, night: data.onDutyTonight })}
          </span>
        )}
        {editor && (
          <Link to="/admin/veterinaires/nouveau" className={buttonClass({ size: 'sm', variant: 'primary' })}>
            <Plus aria-hidden />
            {t('adm.vets.add')}
          </Link>
        )}
      </AdminHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex h-11 w-full max-w-md items-center gap-2 rounded-xl border-2 border-field bg-surface px-3 focus-within:border-ink">
          <Search className="size-5 text-muted" aria-hidden />
          <input
            className="min-w-0 flex-1 bg-transparent outline-none"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('adm.vets.search')}
            aria-label={t('adm.vets.search')}
          />
        </label>
        <select
          className={adminSelect}
          value={partner}
          onChange={(e) => setPartner(e.target.value as '' | 'yes' | 'no')}
          aria-label={t('adm.vets.partnerFilter')}
        >
          <option value="">{t('adm.vets.allVets')}</option>
          <option value="yes">{t('adm.vets.partnersOnly')}</option>
          <option value="no">{t('adm.vets.inactiveOnly')}</option>
        </select>
      </div>

      {!data && loading ? (
        <Skeleton rows={4} />
      ) : !data ? (
        <LoadError error={error} onRetry={reload} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {data.items.length === 0 ? (
            <p className="card m-0 p-6 text-center text-ink-2">{t('adm.vets.empty')}</p>
          ) : (
            <ul className="grid gap-3">
              {data.items.map((v) => (
                <li
                  key={v.id}
                  className={`card flex flex-wrap cursor-pointer items-start gap-4 p-4 hover:bg-canvas ${
                    selected === v.id ? 'ring-2 ring-info' : ''
                  } ${v.isPartner ? '' : 'opacity-75'}`}
                  onClick={() => setSelected(v.id)}
                >
                  <span className="grid size-12 flex-none place-items-center rounded-lg bg-info-soft font-display text-lg font-bold text-info">
                    {initials(v.fullName)}
                  </span>
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="mr-1 text-base font-bold">{v.fullName}</h2>
                      {v.isPartner ? status(v) : <Pill tone="off">{t('adm.vets.inactive')}</Pill>}
                      {v.nightDuty && v.availability.state !== 'on_duty' && (
                        <Pill tone="info">
                          <Moon className="size-3.5" aria-hidden />
                          {t('adm.vets.nightDuty')}
                        </Pill>
                      )}
                    </div>
                    <p className="m-0 text-ink-2">
                      {v.clinic}
                      {v.specialty && ` · ${v.specialty}`}
                    </p>
                    <p className="m-0 flex flex-wrap gap-x-2 text-sm text-muted">
                      <span>{languagesText(t, v.languages)}</span>
                      {v.rating !== null && (
                        <span className="inline-flex items-center gap-1">
                          · <Star className="size-3.5 fill-gold text-gold" aria-hidden />
                          {String(v.rating).replace('.', ',')}
                        </span>
                      )}
                      {v.responseMin !== null && <span>· {t('vets.answers', { min: v.responseMin })}</span>}
                      <span className="tabular-nums">· +221 {formatSenegalPhone(v.phone)}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className={buttonClass({ size: 'sm' })}
                    onClick={(e) => {
                      e.stopPropagation();
                      void navigate(`/admin/veterinaires/${v.id}`);
                    }}
                  >
                    <Pencil aria-hidden />
                    {editor ? t('adm.vets.edit') : t('adm.vets.view')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <section className="card p-4 xl:sticky xl:top-4">
            <h2 className="mb-1 font-display text-lg font-bold">{t('adm.vets.zones')}</h2>
            <p className="mt-0 mb-3 text-sm text-muted">{t('adm.vets.zonesHint')}</p>
            <LazyPlacesMap
              places={places}
              selectedId={selected}
              onSelect={setSelected}
              label={t('adm.vets.zones')}
              className="h-[460px] rounded-lg"
            />
          </section>
        </div>
      )}
    </>
  );
}
