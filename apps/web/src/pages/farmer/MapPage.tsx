import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  CircleCheck,
  FileText,
  Fence,
  Lightbulb,
  MapPinOff,
  Minus,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { circleRing, ringCenter, transformRing, type LatLng } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalPhoto } from '../../components/AnimalPhoto';
import { Button, ButtonLink } from '../../components/Button';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { CollarActions } from '../../components/CollarActions';
import { LazyFarmMap } from '../../components/map/LazyFarmMap';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { errorMessage } from '../../lib/herd';
import { timeAgo } from '../../lib/fleet';
import { isAway, placeText, type FarmMapData, type Track, type Zone } from '../../lib/geo';

const STEP = 1.15;

function Legend() {
  const { t } = useTranslation();
  const chip =
    'inline-flex items-center gap-1.5 rounded-md bg-white/95 px-2.5 py-1 text-xs font-bold shadow md:px-3 md:py-1.5 md:text-sm';
  return (
    <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex max-w-[calc(100%-16px)] flex-wrap gap-1 md:bottom-3 md:left-3 md:gap-1.5">
      {(['ok', 'watch', 'alert'] as const).map((s) => (
        <span key={s} className={chip}>
          <span className={`size-3 rounded-full ${s === 'ok' ? 'bg-ok' : s === 'watch' ? 'bg-watch-ring' : 'bg-alert'}`} />
          {t(`status.${s}`)}
        </span>
      ))}
      <span className={chip}>
        <span className="size-3 rounded-sm border-2 border-emerald" />
        {t('map.legend.pasture')}
      </span>
      <span className={chip}>
        <span className="size-3 rounded-sm border-2 border-dotted border-alert" />
        {t('map.legend.forbidden')}
      </span>
    </div>
  );
}

/** Carte du troupeau : où sont mes bêtes, mon pâturage, retrouver une bête (écran B4/B6). */
export function MapPage() {
  const { t } = useTranslation();
  const { farms, loading: herdLoading } = useHerd();
  const farm = farms[0];
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('bete');
  const { data, error, loading, reload, setData } = useApi<FarmMapData>(farm ? `/farms/${farm.id}/map` : null);
  const { data: track } = useApi<Track>(selectedId ? `/animals/${selectedId}/track` : null);
  const [editing, setEditing] = useState<{ zone: Zone; scale: number; center: LatLng } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const draftRing = useMemo(() => {
    if (!editing) return null;
    const z = editing.zone;
    if (z.shape === 'circle') return circleRing(editing.center, (z.radiusM ?? 0) * editing.scale);
    return transformRing(z.ring ?? [], editing.scale, editing.center);
  }, [editing]);

  if (herdLoading || (loading && !data)) {
    return (
      <FarmerPage title={t('nav.map')}>
        <Skeleton rows={4} />
      </FarmerPage>
    );
  }
  if (!data) {
    return (
      <FarmerPage title={t('nav.map')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const active = data.animals.filter((a) => a.lifeStatus === 'active' || a.lifeStatus === 'stolen');
  const away = active.filter((a) => isAway(a.place));
  const others = active.length - away.length;
  const pasture = data.zones.find((z) => z.kind === 'allowed' && z.active);
  const selected = active.find((a) => a.id === selectedId) ?? null;
  const headline = away.length
    ? t('map.away', { count: away.length, name: away[0]!.name })
    : t('map.allIn');
  const sub = away.length
    ? others
      ? t('map.others', { count: others })
      : t('map.othersNone')
    : '';

  const select = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('bete', id);
    else next.delete('bete');
    setParams(next, { replace: true });
  };

  async function allLights() {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api<{ collars: number; queued: number }>(`/farms/${data!.farm.id}/collars/commands`, {
        method: 'POST',
        body: { type: 'led_on' },
      });
      setNotice({
        tone: 'success',
        text: r.queued ? t('map.lightsSent', { count: r.collars }) : t('map.lightsNone'),
      });
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(false);
    }
  }

  async function savePasture() {
    if (!editing) return;
    setBusy(true);
    setNotice(null);
    try {
      const z = editing.zone;
      const original = z.shape === 'circle' ? z.center! : ringCenter(z.ring ?? []);
      const moved = Math.abs(original.lat - editing.center.lat) + Math.abs(original.lng - editing.center.lng) > 1e-7;
      const updated = await api<Zone>(`/zones/${z.id}/adjust`, {
        method: 'POST',
        body: { scale: editing.scale, ...(moved ? { center: editing.center } : {}) },
      });
      setData({ ...data!, zones: data!.zones.map((x) => (x.id === updated.id ? updated : x)) });
      setEditing(null);
      setNotice({ tone: 'success', text: t('map.saved') });
      reload();
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FarmerPage title={t('nav.map')}>
      <section
        className={`mb-4 flex flex-wrap items-center gap-4 rounded-3xl p-5 text-white ${
          away.length ? 'bg-[linear-gradient(120deg,#8E1C13,#B42318)]' : 'bg-[linear-gradient(120deg,#0E3B2E,#1C6A4E)]'
        }`}
      >
        <span className="grid size-[60px] flex-none place-items-center rounded-lg bg-white/15">
          {away.length ? <MapPinOff className="size-9" aria-hidden /> : <CircleCheck className="size-9" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl leading-tight font-bold md:text-2xl">{headline}</h2>
          {sub && <p className="mt-1 text-lg opacity-90">{sub}</p>}
        </div>
        <ListenButton text={[headline, sub].filter(Boolean).join('. ')} onDark />
      </section>

      {!pasture && <div className="mb-4"><Notice tone="info">{t('map.noPasture')}</Notice></div>}

      <div className="relative">
        <LazyFarmMap
          label={t('nav.map')}
          center={data.farm.center}
          zones={data.zones}
          animals={active}
          selectedId={selectedId}
          track={selected ? track?.points : undefined}
          draft={draftRing ? { ring: draftRing, kind: 'allowed' } : null}
          hiddenZoneId={editing?.zone.id}
          onMapClick={editing ? (p) => setEditing({ ...editing, center: p }) : () => select(null)}
          onSelect={editing ? undefined : (id) => select(id)}
        />
        <Legend />
      </div>

      {notice && (
        <div className="mt-4">
          <Notice tone={notice.tone}>{notice.text}</Notice>
        </div>
      )}

      {selected && !editing && (
        <section className="card mt-4 grid gap-4 p-4 md:grid-cols-[auto_1fr_auto] md:items-center">
          <div className="flex items-center gap-4 md:contents">
            <AnimalPhoto
              species={selected.species}
              status={selected.status}
              size={72}
              name={selected.name}
              photoUrl={selected.photoUrl}
              collar={selected.collar?.serial}
              stolen={selected.lifeStatus === 'stolen'}
            />
            <div className="min-w-0">
              <h3 className="font-display text-2xl font-bold">{selected.name}</h3>
              <p className={`m-0 text-lg font-bold ${isAway(selected.place) ? 'text-alert' : 'text-ok'}`}>
                {placeText(t, selected.place)}
              </p>
              {selected.position && (
                <p className="m-0 text-ink-2">
                  {t('place.seen', { ago: timeAgo(t, selected.position.ts) })}
                  {track && track.points.length > 1 && ` · ${t('map.trail')}`}
                </p>
              )}
            </div>
          </div>
          <div className="grid gap-2 md:min-w-[280px]">
            <ButtonLink to={`/eleveur/betes/${selected.id}`} size="sm">
              <FileText aria-hidden />
              {t('map.seeAnimal')}
            </ButtonLink>
            {selected.collar && <CollarActions animalId={selected.id} name={selected.name} compact />}
          </div>
        </section>
      )}

      {editing ? (
        <section className="mt-4 grid gap-4 rounded-3xl border-2 border-gold bg-gold-soft p-5">
          <h2 className="font-display text-2xl font-bold">{t('map.editTitle')}</h2>
          <p className="m-0 text-lg">{t('map.editHelp')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button size="xl" onClick={() => setEditing({ ...editing, scale: Math.min(5, editing.scale * STEP) })}>
              <Plus aria-hidden />
              {t('map.bigger')}
            </Button>
            <Button
              size="xl"
              disabled={editing.scale <= 1}
              onClick={() => setEditing({ ...editing, scale: Math.max(1, editing.scale / STEP) })}
            >
              <Minus aria-hidden />
              {t('map.smaller')}
            </Button>
            <Button size="xl" variant="ok" disabled={busy} onClick={() => void savePasture()}>
              <Save aria-hidden />
              {t('map.save')}
            </Button>
            <Button size="xl" disabled={busy} onClick={() => setEditing(null)}>
              <X aria-hidden />
              {t('map.cancel')}
            </Button>
          </div>
        </section>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Button size="xl" disabled={busy} onClick={() => void allLights()}>
            <Lightbulb aria-hidden />
            {t('map.allLights')}
          </Button>
          {pasture && data.canAdjustZones && (
            <Button
              size="xl"
              onClick={() => {
                setNotice(null);
                select(null);
                setEditing({
                  zone: pasture,
                  scale: 1,
                  center: pasture.shape === 'circle' ? pasture.center! : ringCenter(pasture.ring ?? []),
                });
              }}
            >
              <Fence aria-hidden />
              {t('map.changePasture')}
            </Button>
          )}
        </div>
      )}
    </FarmerPage>
  );
}
