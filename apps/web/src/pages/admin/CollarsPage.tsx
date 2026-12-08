import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus, Search } from 'lucide-react';
import { DEVICE_STATES, formatDate, formatTime, type DeviceIssue, type DeviceState } from '@xellou/shared';
import { AdminHeader, adminSelect, Modal, Pager } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { DeviceForm } from '../../components/DeviceForm';
import { BatteryText, DeviceStateMini, IssuePills, SignalText } from '../../components/DeviceBits';
import { useAuth } from '../../auth/AuthProvider';
import { useApi } from '../../lib/useApi';
import { useDebounced } from '../../lib/admin';
import { canManageFleet, timeAgo, type DevicePage, type DeviceDetail } from '../../lib/fleet';

const LIMIT = 50;
const ISSUES: DeviceIssue[] = ['strap_cut', 'clasp_forced', 'offline', 'low_battery', 'sim_suspended', 'never_seen'];

/** Équipe : parc de colliers (stock, en service, réparation), problèmes à traiter. */
export function CollarsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const state = (DEVICE_STATES as readonly string[]).includes(params.get('etat') ?? '')
    ? (params.get('etat') as DeviceState)
    : '';
  const issue = (ISSUES as string[]).includes(params.get('probleme') ?? '')
    ? (params.get('probleme') as DeviceIssue)
    : '';
  const query = useDebounced(q.trim());
  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
  if (query) qs.set('q', query);
  if (state) qs.set('state', state);
  if (issue) qs.set('issue', issue);
  const { data, error, loading, reload } = useApi<DevicePage>(`/devices?${qs}`);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setOffset(0);
  };

  return (
    <>
      <AdminHeader title={t('admin.collars')}>
        {canManageFleet(user) && (
          <Button size="sm" variant="ok" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            {t('adm.collars.add')}
          </Button>
        )}
      </AdminHeader>

      {data && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t('adm.collars.allStates')}>
          {(['', ...DEVICE_STATES] as const).map((s) => {
            const count = s
              ? (data.byState[s] ?? 0)
              : Object.values(data.byState).reduce((a, b) => a + (b ?? 0), 0);
            return (
              <button
                key={s || 'all'}
                type="button"
                aria-pressed={state === s}
                onClick={() => setFilter('etat', s)}
                className={`inline-flex h-10 items-center gap-2 rounded-xl border-2 px-3 text-sm font-bold ${
                  state === s ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink-2'
                }`}
              >
                {s ? t(`adm.collars.state.${s}`) : t('adm.collars.allStates')}
                <span className="tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      )}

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
            placeholder={t('adm.collars.search')}
            aria-label={t('adm.collars.search')}
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-bold text-muted">
          {t('adm.collars.issueFilter')}
          <select className={adminSelect} value={issue} onChange={(e) => setFilter('probleme', e.target.value)}>
            <option value="">{t('adm.collars.allIssues')}</option>
            {ISSUES.map((i) => (
              <option key={i} value={i}>
                {t(`deviceIssue.${i}`)}
              </option>
            ))}
          </select>
        </label>
        {data && <span className="text-sm text-muted">{t('adm.collars.total', { count: data.total })}</span>}
      </div>

      {!data && loading ? (
        <Skeleton rows={4} />
      ) : !data ? (
        <LoadError error={error} onRetry={reload} />
      ) : data.items.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.collars.empty')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-stack w-full min-w-[900px] border-collapse text-left text-sm">
            <thead className="border-b border-line text-xs text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colCollar')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colAnimal')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colState')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colBattery')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colSignal')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.collars.colLastSeen')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((d) => (
                <tr
                  key={d.id}
                  className="cursor-pointer border-b border-line-2 last:border-0 hover:bg-canvas"
                  onClick={() => void navigate(`/admin/colliers/${d.id}`)}
                >
                  <td className="px-4 py-2.5">
                    <Link
                      to={`/admin/colliers/${d.id}`}
                      className="font-bold tabular-nums hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {d.serial}
                    </Link>
                    <div className="text-sm text-muted">v{d.firmware}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    {d.animal ? (
                      <>
                        <b>{d.animal.name}</b>
                        <div className="text-sm text-muted">{d.animal.farmName}</div>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      <DeviceStateMini device={d} quiet />
                      <IssuePills issues={d.issues} />
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <BatteryText pct={d.batteryPct} />
                  </td>
                  <td className="px-4 py-2.5">
                    <SignalText rssi={d.rssi} />
                  </td>
                  <td className="px-4 py-2.5 text-sm tabular-nums">
                    {d.lastSeenAt ? (
                      <span title={`${formatDate(new Date(d.lastSeenAt))} ${formatTime(new Date(d.lastSeenAt))}`}>
                        {timeAgo(t, d.lastSeenAt)}
                      </span>
                    ) : (
                      <span className="text-muted">{t('adm.collars.never')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager offset={offset} limit={LIMIT} total={data.total} onChange={setOffset} />}

      {adding && (
        <Modal title={t('adm.collars.add')} onClose={() => setAdding(false)}>
          <DeviceForm
            onDone={(d: DeviceDetail) => {
              setAdding(false);
              void navigate(`/admin/colliers/${d.id}`);
            }}
            onCancel={() => setAdding(false)}
          />
        </Modal>
      )}
    </>
  );
}
