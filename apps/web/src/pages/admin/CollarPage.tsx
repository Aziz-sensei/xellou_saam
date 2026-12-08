import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Box,
  Lightbulb,
  Link2,
  Link2Off,
  Pencil,
  Power,
  PowerOff,
  Search,
  Trash2,
  Volume2,
  Wrench,
} from 'lucide-react';
import { formatDate, formatTime } from '@xellou/shared';
import { AdminHeader, adminInput, Modal, Pill } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { DeviceForm } from '../../components/DeviceForm';
import { BatteryText, DeviceStateMini, IssuePills, SignalText } from '../../components/DeviceBits';
import { useAuth } from '../../auth/AuthProvider';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useDebounced } from '../../lib/admin';
import { errorMessage, type AnimalSummary, type Page } from '../../lib/herd';
import { canCommand, canManageFleet, timeAgo, type Command, type DeviceDetail } from '../../lib/fleet';

const dt = (iso: string) => `${formatDate(new Date(iso))} ${formatTime(new Date(iso))}`;
const comma = (v: number) => String(v).replace('.', ',');

type Dialog = 'edit' | 'assign' | 'unassign' | 'suspend' | 'retire' | null;

/** Équipe : supervision d'un collier (écran A5) — état, pose, SIM, commandes, messages. */
export function CollarPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data: d, error, loading, reload, setData } = useApi<DeviceDetail>(`/devices/${id}`);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  if (!d) return loading ? <Skeleton rows={3} /> : <LoadError error={error} onRetry={reload} />;
  const manage = canManageFleet(user);

  async function run(path: string, body?: unknown) {
    setBusy(true);
    setFailure(null);
    try {
      setData(await api<DeviceDetail>(`/devices/${id}${path}`, { method: path ? 'POST' : 'PATCH', body }));
      setDialog(null);
    } catch (e) {
      setFailure(errorMessage(t, e));
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }

  async function command(type: 'led_on' | 'voice') {
    setBusy(true);
    setFailure(null);
    try {
      const commands = await api<Command[]>(`/devices/${id}/commands`, { method: 'POST', body: { type } });
      setData({ ...d!, commands });
    } catch (e) {
      setFailure(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  const facts: [string, React.ReactNode][] = [
    [t('adm.collars.firmware'), `v${d.firmware}`],
    [t('adm.collars.radioId'), <span className="font-mono">{d.radioId ?? '—'}</span>],
    [t('adm.collars.sim'), <span className="font-mono">{d.simIccid ?? '—'}</span>],
    [t('adm.animals.createdAt'), formatDate(new Date(d.createdAt))],
  ];
  const service: [string, React.ReactNode][] = [
    [t('adm.collars.colBattery'), <BatteryText pct={d.batteryPct} />],
    [t('adm.collars.colSignal'), <SignalText rssi={d.rssi} />],
    [
      t('adm.collars.colLastSeen'),
      d.lastSeenAt ? (
        <span title={dt(d.lastSeenAt)}>{timeAgo(t, d.lastSeenAt)}</span>
      ) : (
        t('adm.collars.never')
      ),
    ],
    [
      t('adm.collars.strap'),
      <Pill tone={d.strapOk ? 'ok' : 'alert'}>{d.strapOk ? t('adm.collars.strapOk') : t('adm.collars.strapCut')}</Pill>,
    ],
    [
      t('adm.collars.clasp'),
      <Pill tone={d.claspState === 'locked' ? 'ok' : 'alert'}>{t(`adm.collars.claspState.${d.claspState}`)}</Pill>,
    ],
    [
      t('adm.collars.simLabel'),
      <Pill tone={d.simActive ? 'ok' : 'off'}>{d.simActive ? t('adm.collars.simActive') : t('adm.collars.simSuspended')}</Pill>,
    ],
  ];

  return (
    <>
      <AdminHeader
        back={{ to: '/admin/colliers', label: t('adm.collars.back') }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="tabular-nums">{d.serial}</span>
            <DeviceStateMini device={d} />
            <IssuePills issues={d.issues} />
          </span>
        }
      >
        {manage && (
          <Button size="sm" onClick={() => setDialog('edit')}>
            <Pencil aria-hidden />
            {t('adm.collars.edit')}
          </Button>
        )}
        {manage && d.state !== 'retired' && (
          <Button size="sm" onClick={() => (d.simActive ? setDialog('suspend') : void run('/sim', { active: true }))} disabled={busy}>
            {d.simActive ? <PowerOff aria-hidden /> : <Power aria-hidden />}
            {d.simActive ? t('adm.collars.suspendSim') : t('adm.collars.resumeSim')}
          </Button>
        )}
      </AdminHeader>

      {failure && (
        <div className="mb-4">
          <Notice tone="error">{failure}</Notice>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="card grid content-start gap-4 p-5">
          <h2 className="font-display text-lg font-bold">{t('adm.collars.colAnimal')}</h2>
          {d.animal ? (
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <Link to={`/admin/animaux/${d.animal.id}`} className="text-lg font-bold underline underline-offset-4">
                  {d.animal.name}
                </Link>
                <div className="text-sm text-muted">
                  {d.animal.farmName} · {d.animal.ownerName} ·{' '}
                  {t('adm.collars.since', { date: formatDate(new Date(d.animal.since)) })}
                </div>
              </div>
              {manage && (
                <Button size="sm" className="ml-auto" onClick={() => setDialog('unassign')}>
                  <Link2Off aria-hidden />
                  {t('adm.collars.unassign')}
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-ink-2">—</span>
              {manage && d.state === 'stock' && (
                <Button size="sm" variant="ok" className="ml-auto" onClick={() => setDialog('assign')}>
                  <Link2 aria-hidden />
                  {t('adm.collars.assign')}
                </Button>
              )}
            </div>
          )}
          {d.state === 'active' && canCommand(user) && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button size="sm" disabled={busy} onClick={() => void command('led_on')}>
                <Lightbulb aria-hidden />
                {t('collar.blink')}
              </Button>
              <Button size="sm" disabled={busy} onClick={() => void command('voice')}>
                <Volume2 aria-hidden />
                {t('collar.ring')}
              </Button>
            </div>
          )}
          {manage && !d.animal && d.state !== 'retired' && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {d.state !== 'maintenance' ? (
                <Button size="sm" disabled={busy} onClick={() => void run('', { state: 'maintenance' })}>
                  <Wrench aria-hidden />
                  {t('adm.collars.toMaintenance')}
                </Button>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => void run('', { state: 'stock' })}>
                  <Box aria-hidden />
                  {t('adm.collars.toStock')}
                </Button>
              )}
              <Button size="sm" variant="dangerOutline" disabled={busy} onClick={() => setDialog('retire')}>
                <Trash2 aria-hidden />
                {t('adm.collars.retire')}
              </Button>
            </div>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.service')}</h2>
          <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {service.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="m-0 font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.identity')}</h2>
          <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="m-0 font-bold break-all">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.commands')}</h2>
          {d.commands.length === 0 ? (
            <p className="m-0 text-ink-2">{t('adm.collars.noCommands')}</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {d.commands.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <b>{t(`collar.cmd.${c.type}`)}</b>
                  <Pill tone={c.status === 'acknowledged' ? 'ok' : c.status === 'expired' || c.status === 'failed' ? 'alert' : 'info'}>
                    {t(`collar.status.${c.status}`)}
                  </Pill>
                  <span className="ml-auto text-sm text-muted tabular-nums">{dt(c.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.history')}</h2>
          {d.history.length === 0 ? (
            <p className="m-0 text-ink-2">{t('adm.collars.noHistory')}</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {d.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-baseline gap-2 text-sm">
                  <Link to={`/admin/animaux/${h.animalId}`} className="font-bold hover:underline">
                    {h.animalName}
                  </Link>
                  <span className="text-muted">{h.farmName}</span>
                  <span className="ml-auto text-sm tabular-nums text-ink-2">
                    {formatDate(new Date(h.startedAt))} <ArrowRight className="inline size-4 align-[-2px]" aria-hidden /><span className="sr-only">→</span> {h.endedAt ? formatDate(new Date(h.endedAt)) : t('adm.collars.present')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card overflow-x-auto p-5 lg:col-span-2">
          <h2 className="mb-3 font-display text-lg font-bold">{t('adm.collars.messages')}</h2>
          {d.messages.length === 0 ? (
            <p className="m-0 text-ink-2">{t('adm.collars.noMessages')}</p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-sm whitespace-nowrap tabular-nums">
              <thead className="text-xs text-muted uppercase">
                <tr>
                  <th className="py-1.5 pr-3 font-bold">{t('adm.collars.colTime')}</th>
                  <th className="py-1.5 pr-3 font-bold">{t('adm.collars.colTemp')}</th>
                  <th className="py-1.5 pr-3 font-bold">{t('adm.collars.colActivity')}</th>
                  <th className="py-1.5 pr-3 font-bold">{t('adm.collars.colBattery')}</th>
                  <th className="py-1.5 pr-3 font-bold">{t('adm.collars.colSignal')}</th>
                  <th className="py-1.5 font-bold">{t('adm.collars.colPosition')}</th>
                </tr>
              </thead>
              <tbody>
                {d.messages.map((m) => (
                  <tr key={m.ts} className="border-t border-line-2">
                    <td className="py-1.5 pr-3">{dt(m.ts)}</td>
                    <td className="py-1.5 pr-3">{m.tempC !== null ? `${comma(Math.round(m.tempC * 10) / 10)} °C` : '—'}</td>
                    <td className="py-1.5 pr-3">{m.activity ?? '—'}</td>
                    <td className="py-1.5 pr-3">{m.batteryPct !== null ? `${m.batteryPct} %` : '—'}</td>
                    <td className="py-1.5 pr-3">{m.rssi !== null ? `${m.rssi} dBm` : '—'}</td>
                    <td className="py-1.5 font-mono text-xs">
                      {m.lat !== null && m.lng !== null ? `${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {dialog === 'edit' && (
        <Modal title={`${t('adm.collars.edit')} · ${d.serial}`} onClose={() => setDialog(null)}>
          <DeviceForm
            device={d}
            onDone={(nd) => {
              setData(nd);
              setDialog(null);
            }}
            onCancel={() => setDialog(null)}
          />
        </Modal>
      )}
      {dialog === 'assign' && (
        <Modal title={`${t('adm.collars.assign')} · ${d.serial}`} onClose={() => setDialog(null)}>
          <AssignPicker busy={busy} onPick={(animalId) => void run('/assign', { animalId })} />
        </Modal>
      )}
      {dialog === 'unassign' && d.animal && (
        <Confirm
          title={t('adm.collars.unassign')}
          text={t('adm.collars.confirmUnassign', { serial: d.serial, name: d.animal.name })}
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => void run('/unassign')}
        />
      )}
      {dialog === 'suspend' && (
        <Confirm
          title={t('adm.collars.suspendSim')}
          text={t('adm.collars.confirmSuspend', { serial: d.serial })}
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => void run('/sim', { active: false })}
        />
      )}
      {dialog === 'retire' && (
        <Confirm
          title={t('adm.collars.retire')}
          text={t('adm.collars.confirmRetire', { serial: d.serial })}
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={() => void run('', { state: 'retired' })}
        />
      )}
    </>
  );
}

function Confirm({
  title,
  text,
  busy,
  onClose,
  onConfirm,
}: {
  title: string;
  text: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal title={title} onClose={onClose}>
      <div className="grid gap-4">
        <p className="m-0">{text}</p>
        <div className="flex justify-end gap-2">
          <Button size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={onConfirm}>
            {title}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Choix de la bête qui recevra le collier (recherche par nom ou ferme). */
function AssignPicker({ busy, onPick }: { busy: boolean; onPick: (animalId: string) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const qs = new URLSearchParams({ limit: '20' });
  if (query) qs.set('q', query);
  const { data } = useApi<Page<AnimalSummary>>(`/animals?${qs}`);
  return (
    <div className="grid gap-3">
      <label className="flex h-11 items-center gap-2 rounded-xl border-2 border-field bg-surface px-3 focus-within:border-ink">
        <Search className="size-5 text-muted" aria-hidden />
        <input
          className={`${adminInput} h-auto border-0 p-0 focus:ring-0`}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('adm.collars.searchAnimal')}
          aria-label={t('adm.collars.searchAnimal')}
        />
      </label>
      {data && data.items.length === 0 && <p className="m-0 text-ink-2">{t('adm.collars.noneFound')}</p>}
      <ul className="m-0 grid max-h-[50dvh] list-none gap-1 overflow-y-auto p-0">
        {data?.items
          .filter((a) => a.lifeStatus === 'active' || a.lifeStatus === 'stolen')
          .map((a) => (
            <li key={a.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(a.id)}
                className="grid w-full gap-0.5 rounded-xl border border-line px-3 py-2 text-left hover:border-emerald hover:bg-canvas disabled:opacity-50"
              >
                <b>{a.name}</b>
                <span className="text-sm text-muted">
                  {t(`species.${a.species}`)} · {a.farmName}
                  {a.collar && ` · ${t('adm.collars.hasCollar', { serial: a.collar.serial })}`}
                </span>
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
