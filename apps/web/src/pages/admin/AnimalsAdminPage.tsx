import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Search, ShieldAlert } from 'lucide-react';
import { SPECIES } from '@xellou/shared';
import { AdminHeader, adminSelect, Pager, Pill, StateMini } from '../../components/AdminUi';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useApi } from '../../lib/useApi';
import { useDebounced } from '../../lib/admin';
import type { AnimalSummary, Page } from '../../lib/herd';

const LIMIT = 50;
const LIFE = ['', 'stolen', 'sold', 'dead', 'all'] as const;
const LIFE_LABEL: Record<(typeof LIFE)[number], string> = {
  '': 'lifeCurrent',
  stolen: 'lifeStolen',
  sold: 'lifeSold',
  dead: 'lifeDead',
  all: 'lifeAll',
};

/** Équipe : tous les animaux, filtres, et registre des déclarations de vol (statut VOLÉ). */
export function AnimalsAdminPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const species = params.get('espece') ?? '';
  const life = (LIFE as readonly string[]).includes(params.get('statut') ?? '')
    ? (params.get('statut') ?? '')
    : '';
  const query = useDebounced(q.trim());
  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
  if (query) qs.set('q', query);
  if (species) qs.set('species', species);
  if (life) qs.set('lifeStatus', life);
  const { data, error, loading, reload } = useApi<Page<AnimalSummary>>(`/animals?${qs}`);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setOffset(0);
  };

  return (
    <>
      <AdminHeader title={life === 'stolen' ? t('adm.animals.lifeStolen') : t('admin.animals')}>
        {life !== 'stolen' && (
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-xl border-2 border-alert-line bg-surface px-3.5 font-bold text-alert"
            onClick={() => setFilter('statut', 'stolen')}
          >
            <ShieldAlert className="size-5" aria-hidden />
            {t('adm.animals.lifeStolen')}
          </button>
        )}
      </AdminHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex h-11 w-full max-w-md items-center gap-2 rounded-xl border-2 border-field bg-surface px-3 focus-within:border-ink">
          <Search className="size-5 text-muted" aria-hidden />
          <input
            className="min-w-0 flex-1 bg-transparent outline-none"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setOffset(0);
            }}
            placeholder={t('adm.animals.search')}
            aria-label={t('adm.animals.search')}
          />
        </label>
        <select
          className={adminSelect}
          value={species}
          onChange={(e) => setFilter('espece', e.target.value)}
          aria-label={t('adm.animals.allSpecies')}
        >
          <option value="">{t('adm.animals.allSpecies')}</option>
          {SPECIES.map((s) => (
            <option key={s} value={s}>
              {t(`species.${s}`)}
            </option>
          ))}
        </select>
        <select
          className={adminSelect}
          value={life}
          onChange={(e) => setFilter('statut', e.target.value)}
          aria-label={t('adm.animals.colPassport')}
        >
          {LIFE.map((l) => (
            <option key={l} value={l}>
              {t(`adm.animals.${LIFE_LABEL[l]}`)}
            </option>
          ))}
        </select>
        {data && (
          <span className="text-sm text-muted">
            {t('adm.animals.total', { count: data.total })}
          </span>
        )}
      </div>

      {!data && loading ? (
        <Skeleton rows={4} />
      ) : !data ? (
        <LoadError error={error} onRetry={reload} />
      ) : data.items.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.animals.empty')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-stack w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="border-b border-line text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.animals.colAnimal')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.animals.colFarm')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.animals.colHealth')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.animals.colPassport')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.animals.colCollar')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((a) => (
                <tr
                  key={a.id}
                  className="cursor-pointer border-b border-line-2 last:border-0 hover:bg-canvas"
                  onClick={() => void navigate(`/admin/animaux/${a.id}`)}
                >
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3">
                      <AnimalPhoto
                        species={a.species}
                        status={a.status}
                        size={44}
                        name={a.name}
                        photoUrl={a.photoUrl}
                        collar={a.collar?.serial}
                        stolen={a.lifeStatus === 'stolen'}
                      />
                      <div>
                        <Link
                          to={`/admin/animaux/${a.id}`}
                          className="font-bold hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {a.name}
                        </Link>
                        <div className="text-sm text-muted">
                          {t(`species.${a.species}`)} · {a.breed} · {t(`sex.${a.sex}`)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">{a.farmName}</td>
                  <td className="px-4 py-2.5">
                    <StateMini status={a.status} noCollar={!a.collar} />
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill
                      tone={
                        a.lifeStatus === 'active'
                          ? 'ok'
                          : a.lifeStatus === 'stolen'
                            ? 'alert'
                            : 'off'
                      }
                    >
                      {a.lifeStatus === 'stolen' && (
                        <ShieldAlert className="size-3.5" aria-hidden />
                      )}
                      {t(`life.${a.lifeStatus}`, { context: a.sex })}
                    </Pill>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {a.collar ? (
                      <>
                        <b>{a.collar.serial}</b>
                        {a.collar.batteryPct !== null && (
                          <span className="text-muted"> · {a.collar.batteryPct} %</span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager offset={offset} limit={LIMIT} total={data.total} onChange={setOffset} />}
    </>
  );
}
