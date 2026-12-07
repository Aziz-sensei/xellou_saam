import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Circle, Eye, EyeOff, Fence, MapPin, Pentagon, Save, ShieldBan, Trash2, Undo2, X } from 'lucide-react';
import { circleRing, GEOFENCE_RULES, type LatLng, type ZoneKind, type ZoneShape } from '@xellou/shared';
import { AdminField, AdminHeader, adminInput, Modal, Pill, StateMini } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { LazyFarmMap } from '../../components/map/LazyFarmMap';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { errorMessage } from '../../lib/herd';
import { distanceText, isAway, placeText, type FarmMapData, type Zone } from '../../lib/geo';

interface DrawState {
  kind: ZoneKind;
  shape: ZoneShape;
  name: string;
  center: LatLng | null;
  radiusM: number;
  points: LatLng[];
}

type Mode = { type: 'view' } | { type: 'locate' } | ({ type: 'draw' } & DrawState);

/** Équipe : pâturages et zones interdites d'une exploitation (dessin à l'installation, RG-09). */
export function FarmMapPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { data, error, loading, reload, setData } = useApi<FarmMapData>(`/farms/${id}/map`);
  const [mode, setMode] = useState<Mode>({ type: 'view' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [removing, setRemoving] = useState<Zone | null>(null);

  const draft = useMemo(() => {
    if (mode.type !== 'draw') return null;
    if (mode.shape === 'circle') {
      return mode.center ? { ring: circleRing(mode.center, mode.radiusM), kind: mode.kind } : null;
    }
    return mode.points.length ? { ring: mode.points, kind: mode.kind, open: mode.points.length < 3 } : null;
  }, [mode]);

  if (!data) return loading ? <Skeleton rows={4} /> : <LoadError error={error} onRetry={reload} />;
  const editable = data.canEditZones;

  async function act(fn: () => Promise<void>, ok?: string) {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice({ tone: 'success', text: ok });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(false);
    }
  }

  function startDraw(kind: ZoneKind) {
    setNotice(null);
    setMode({
      type: 'draw',
      kind,
      shape: 'circle',
      name: kind === 'allowed' ? t('map.legend.pasture') : '',
      center: null,
      radiusM: 200,
      points: [],
    });
  }

  function onMapClick(p: LatLng) {
    if (mode.type === 'locate') {
      void act(async () => {
        await api(`/farms/${id}/location`, { method: 'PUT', body: p });
        setData({ ...data!, farm: { ...data!.farm, center: p } });
        setMode({ type: 'view' });
      }, t('adm.map.located'));
    } else if (mode.type === 'draw') {
      if (mode.shape === 'circle') setMode({ ...mode, center: p });
      else if (mode.points.length < GEOFENCE_RULES.maxVertices) setMode({ ...mode, points: [...mode.points, p] });
    }
  }

  const canSave =
    mode.type === 'draw' &&
    mode.name.trim().length > 0 &&
    (mode.shape === 'circle' ? !!mode.center : mode.points.length >= 3);

  function save() {
    if (mode.type !== 'draw') return;
    const body =
      mode.shape === 'circle'
        ? { name: mode.name, kind: mode.kind, shape: 'circle', center: mode.center, radiusM: mode.radiusM }
        : { name: mode.name, kind: mode.kind, shape: 'polygon', ring: mode.points };
    void act(async () => {
      const z = await api<Zone>(`/farms/${id}/zones`, { method: 'POST', body });
      setData({ ...data!, zones: [...data!.zones, z] });
      setMode({ type: 'view' });
      reload();
    });
  }

  function toggle(z: Zone) {
    void act(async () => {
      const u = await api<Zone>(`/zones/${z.id}`, { method: 'PATCH', body: { active: !z.active } });
      setData({ ...data!, zones: data!.zones.map((x) => (x.id === u.id ? u : x)) });
      reload();
    });
  }

  function remove(z: Zone) {
    void act(async () => {
      await api(`/zones/${z.id}`, { method: 'DELETE' });
      setData({ ...data!, zones: data!.zones.filter((x) => x.id !== z.id) });
      setRemoving(null);
      reload();
    });
  }

  const animals = data.animals.filter((a) => a.lifeStatus === 'active' || a.lifeStatus === 'stolen');
  const help =
    mode.type === 'locate'
      ? t('adm.map.locateHelp')
      : mode.type === 'draw'
        ? mode.shape === 'circle'
          ? t('adm.map.circleHelp')
          : t('adm.map.polygonHelp')
        : null;

  return (
    <>
      <AdminHeader
        back={{ to: '/admin/eleveurs', label: t('admin.breeders') }}
        title={t('adm.map.title', { farm: data.farm.name })}
      >
        {editable && mode.type === 'view' && (
          <>
            <Button size="sm" onClick={() => setMode({ type: 'locate' })}>
              <MapPin aria-hidden />
              {t('adm.map.locate')}
            </Button>
            <Button size="sm" variant="ok" onClick={() => startDraw('allowed')}>
              <Fence aria-hidden />
              {t('adm.map.newPasture')}
            </Button>
            <Button size="sm" variant="dangerOutline" onClick={() => startDraw('forbidden')}>
              <ShieldBan aria-hidden />
              {t('adm.map.newForbidden')}
            </Button>
          </>
        )}
      </AdminHeader>

      {notice && (
        <div className="mb-4">
          <Notice tone={notice.tone}>{notice.text}</Notice>
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid content-start gap-3">
          {help && <Notice tone="info">{help}</Notice>}
          <LazyFarmMap
            label={t('adm.map.title', { farm: data.farm.name })}
            className="h-[68vh] min-h-[420px]"
            center={data.farm.center}
            zones={data.zones}
            animals={animals}
            draft={draft}
            onMapClick={mode.type === 'view' ? undefined : onMapClick}
          />
        </div>

        <div className="grid content-start gap-4">
          {mode.type === 'draw' && (
            <section className="card grid gap-4 border-2 border-gold p-5">
              <h2 className="font-display text-lg font-semibold">
                {mode.kind === 'allowed' ? t('adm.map.newPasture') : t('adm.map.newForbidden')}
              </h2>
              <AdminField label={t('adm.map.name')}>
                <input
                  className={adminInput}
                  value={mode.name}
                  maxLength={60}
                  onChange={(e) => setMode({ ...mode, name: e.target.value })}
                />
              </AdminField>
              <div className="grid gap-1.5">
                <span className="text-[15px] font-bold">{t('adm.map.chooseShape')}</span>
                <div className="flex gap-2" role="group">
                  {(['circle', 'polygon'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={mode.shape === s}
                      onClick={() => setMode({ ...mode, shape: s, center: null, points: [] })}
                      className={`inline-flex h-10 items-center gap-2 rounded-xl border-2 px-3 font-bold ${
                        mode.shape === s ? 'border-forest bg-forest text-white' : 'border-line bg-surface'
                      }`}
                    >
                      {s === 'circle' ? <Circle className="size-4" aria-hidden /> : <Pentagon className="size-4" aria-hidden />}
                      {t(`adm.map.shape.${s}`)}
                    </button>
                  ))}
                </div>
              </div>
              {mode.shape === 'circle' ? (
                <div className="grid gap-1.5">
                  <span className="text-[15px] font-bold">{t('adm.map.radius')}</span>
                  <div className="flex flex-wrap gap-2">
                    {GEOFENCE_RULES.presetRadiiM.map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={mode.radiusM === r}
                        onClick={() => setMode({ ...mode, radiusM: r })}
                        className={`h-10 rounded-xl border-2 px-3 font-bold tabular-nums ${
                          mode.radiusM === r ? 'border-forest bg-forest text-white' : 'border-line bg-surface'
                        }`}
                      >
                        {distanceText(r)}
                      </button>
                    ))}
                    <input
                      type="number"
                      className={`${adminInput} w-28`}
                      min={GEOFENCE_RULES.minRadiusM}
                      max={GEOFENCE_RULES.maxRadiusM}
                      step={10}
                      value={mode.radiusM}
                      aria-label={t('adm.map.radius')}
                      onChange={(e) => setMode({ ...mode, radiusM: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold tabular-nums">{t('adm.map.points', { count: mode.points.length })}</span>
                  <Button
                    size="sm"
                    className="ml-auto"
                    disabled={!mode.points.length}
                    onClick={() => setMode({ ...mode, points: mode.points.slice(0, -1) })}
                  >
                    <Undo2 aria-hidden />
                    {t('adm.map.undo')}
                  </Button>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button size="sm" onClick={() => setMode({ type: 'view' })}>
                  <X aria-hidden />
                  {t('adm.map.cancel')}
                </Button>
                <Button size="sm" variant="ok" disabled={!canSave || busy} onClick={save}>
                  <Save aria-hidden />
                  {t('adm.map.save')}
                </Button>
              </div>
            </section>
          )}
          {mode.type === 'locate' && (
            <Button size="sm" onClick={() => setMode({ type: 'view' })}>
              <X aria-hidden />
              {t('adm.map.cancel')}
            </Button>
          )}

          <section className="card p-5">
            <h2 className="mb-3 font-display text-lg font-semibold">{t('adm.map.zones')}</h2>
            {data.zones.length === 0 ? (
              <p className="m-0 text-ink-2">{t('adm.map.noZones')}</p>
            ) : (
              <ul className="m-0 grid list-none gap-2 p-0">
                {data.zones.map((z) => (
                  <li key={z.id} className="grid gap-2 rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className={z.active ? '' : 'text-muted line-through'}>{z.name}</b>
                      <Pill tone={z.kind === 'allowed' ? 'ok' : 'alert'}>{t(`adm.map.kind.${z.kind}`)}</Pill>
                      {!z.active && <Pill tone="off">{t('adm.map.inactive')}</Pill>}
                      <span className="ml-auto text-sm text-muted">
                        {t(`adm.map.shape.${z.shape}`)}
                        {z.radiusM ? ` · ${distanceText(z.radiusM)}` : ''}
                      </span>
                    </div>
                    {editable && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={busy} onClick={() => toggle(z)}>
                          {z.active ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                          {z.active ? t('adm.map.disable') : t('adm.map.enable')}
                        </Button>
                        <Button size="sm" variant="dangerOutline" disabled={busy} onClick={() => setRemoving(z)}>
                          <Trash2 aria-hidden />
                          {t('adm.map.remove')}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-display text-lg font-semibold">{t('adm.map.animals')}</h2>
            <ul className="m-0 grid max-h-[420px] list-none gap-1 overflow-y-auto p-0">
              {[...animals]
                .sort((a, b) => Number(isAway(b.place)) - Number(isAway(a.place)) || a.name.localeCompare(b.name))
                .map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-2 border-b border-line-2 py-1.5 last:border-0">
                    <Link to={`/admin/animaux/${a.id}`} className="font-bold hover:underline">
                      {a.name}
                    </Link>
                    <StateMini status={a.status} noCollar={!a.collar} />
                    <span className={`ml-auto text-sm ${isAway(a.place) ? 'font-bold text-alert' : 'text-ink-2'}`}>
                      {a.position ? placeText(t, a.place) : t('map.noPosition')}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      </div>

      {removing && (
        <Modal title={t('adm.map.remove')} onClose={() => setRemoving(null)}>
          <div className="grid gap-4">
            <p className="m-0">{t('adm.map.confirmRemove', { name: removing.name })}</p>
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => setRemoving(null)}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" variant="danger" disabled={busy} onClick={() => remove(removing)}>
                <Trash2 aria-hidden />
                {t('adm.map.remove')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

