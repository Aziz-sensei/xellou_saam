import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Search, UserPlus } from 'lucide-react';
import { formatDate, formatSenegalPhone, LANGUAGES } from '@xellou/shared';
import { Button } from '../../components/Button';
import { AdminHeader, Modal, Pager, Pill } from '../../components/AdminUi';
import { BreederForm } from '../../components/BreederForm';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useAuth } from '../../auth/AuthProvider';
import { useApi } from '../../lib/useApi';
import { canEdit, useDebounced, type Breeder } from '../../lib/admin';
import type { Page } from '../../lib/herd';

const LIMIT = 50;

/** Équipe : liste des éleveurs, recherche et inscription. */
export function BreedersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const query = useDebounced(q.trim());
  const { data, error, loading, reload } = useApi<Page<Breeder>>(
    `/breeders?limit=${LIMIT}&offset=${offset}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );

  return (
    <>
      <AdminHeader title={t('admin.breeders')}>
        {canEdit(user) && (
          <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
            <UserPlus aria-hidden />
            {t('adm.breeders.add')}
          </Button>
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
            placeholder={t('adm.breeders.search')}
            aria-label={t('adm.breeders.search')}
          />
        </label>
        {data && (
          <span className="text-sm text-muted">
            {t('adm.breeders.total', { count: data.total })}
          </span>
        )}
      </div>

      {!data && loading ? (
        <Skeleton rows={4} />
      ) : !data ? (
        <LoadError error={error} onRetry={reload} />
      ) : data.items.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.breeders.empty')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-stack w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="border-b border-line text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.breeders.colName')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.breeders.colFarms')}</th>
                <th className="px-4 py-3 text-right font-bold">{t('adm.breeders.colAnimals')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.breeders.colLanguage')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.breeders.colStatus')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.breeders.colSince')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr
                  key={b.id}
                  className="cursor-pointer border-b border-line-2 last:border-0 hover:bg-canvas"
                  onClick={() => void navigate(`/admin/eleveurs/${b.id}`)}
                >
                  <td className="px-4 py-3">
                    <Link
                      to={`/admin/eleveurs/${b.id}`}
                      className="font-bold hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {b.fullName}
                    </Link>
                    <div className="text-muted tabular-nums">
                      {b.phone ? `+221 ${formatSenegalPhone(b.phone)}` : '—'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {b.farms.length === 0
                      ? '—'
                      : b.farms.map((f) => (
                          <div key={f.id}>
                            {f.name} <span className="text-muted">· {f.region}</span>
                          </div>
                        ))}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{b.animalCount}</td>
                  <td className="px-4 py-3">
                    {LANGUAGES.find((l) => l.code === b.language)?.name}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={b.status === 'active' ? 'ok' : 'alert'}>
                      {t(`adm.breeders.${b.status}`)}
                    </Pill>
                  </td>
                  <td className="px-4 py-3 text-muted tabular-nums">
                    {formatDate(new Date(b.createdAt))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager offset={offset} limit={LIMIT} total={data.total} onChange={setOffset} />}

      {creating && (
        <Modal title={t('adm.breeders.formTitle')} onClose={() => setCreating(false)}>
          <BreederForm
            onCancel={() => setCreating(false)}
            onCreated={(b) => void navigate(`/admin/eleveurs/${b.id}`)}
          />
        </Modal>
      )}
    </>
  );
}
