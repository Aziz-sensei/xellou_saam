import { useEffect, useLayoutEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatBoundsLike, MapMouseEvent } from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
// Le « worker » de MapLibre est servi comme fichier à part (Vite le copie tel quel au build).
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { circleRing, GEOFENCE_RULES, type LatLng, ringCenter, transformRing } from '@xellou/shared';
import type { MapAnimal, Zone } from '../../lib/geo';
import { token } from '../../lib/tokens';

/**
 * Carte d'une ferme (MapLibre + fond OpenStreetMap, sans clé ni compte).
 * Pâturages en vert avec la bande d'avertissement en pointillés dorés, zones interdites en rouge,
 * bêtes en pastilles nommées colorées selon leur état, trajet de la bête choisie.
 */

maplibregl.setWorkerUrl(workerUrl);

const STATUS_COLOR: Record<string, string> = {
  ok: token('ok'),
  watch: token('watch-ring'),
  alert: token('alert'),
  off: token('field'),
};

export const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.35 } }],
};

type FC = FeatureCollection;
const fc = (features: Feature[]): FC => ({ type: 'FeatureCollection', features });
const closed = (ring: LatLng[]) => [...ring, ring[0]!].map((p) => [p.lng, p.lat]);

/** Contour affiché d'une zone (un cercle devient un polygone). */
export function zoneRing(z: Pick<Zone, 'shape' | 'center' | 'radiusM' | 'ring'>): LatLng[] {
  if (z.shape === 'circle' && z.center && z.radiusM) return circleRing(z.center, z.radiusM);
  return z.ring ?? [];
}

/** Bande d'avertissement (RG-10) : contour intérieur à GEOFENCE_RULES.warningBandM du bord. */
function warningRing(z: Zone): LatLng[] | null {
  if (z.shape === 'circle' && z.center && z.radiusM && z.radiusM > GEOFENCE_RULES.warningBandM * 2) {
    return circleRing(z.center, z.radiusM - GEOFENCE_RULES.warningBandM);
  }
  if (z.shape === 'polygon' && z.ring && z.ring.length >= 3) {
    const c = ringCenter(z.ring);
    const kx = 111_320 * Math.cos((c.lat * Math.PI) / 180);
    const avg =
      z.ring.reduce((s, p) => s + Math.hypot((p.lng - c.lng) * kx, (p.lat - c.lat) * 110_574), 0) /
      z.ring.length;
    if (avg <= GEOFENCE_RULES.warningBandM * 2) return null;
    return transformRing(z.ring, 1 - GEOFENCE_RULES.warningBandM / avg);
  }
  return null;
}

function zoneFeatures(zones: Zone[]): FC {
  return fc(
    zones
      .filter((z) => z.active)
      .map((z) => ({
        type: 'Feature',
        properties: { kind: z.kind },
        geometry: { type: 'Polygon', coordinates: [closed(zoneRing(z))] },
      })),
  );
}

function bandFeatures(zones: Zone[]): FC {
  return fc(
    zones
      .filter((z) => z.active && z.kind === 'allowed')
      .flatMap((z) => {
        const r = warningRing(z);
        return r ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: closed(r) } }] : [];
      }),
  );
}

export interface Draft {
  ring: LatLng[];
  kind: 'allowed' | 'forbidden';
  /** Polygone en cours de dessin : contour encore ouvert. */
  open?: boolean;
}

export default function FarmMap({
  center,
  zones,
  animals,
  selectedId,
  track,
  draft,
  hiddenZoneId,
  onMapClick,
  onSelect,
  className = 'h-[60vh] min-h-[380px]',
  label,
}: {
  center: LatLng | null;
  zones: Zone[];
  animals: MapAnimal[];
  selectedId?: string | null;
  track?: LatLng[];
  draft?: Draft | null;
  /** Zone masquée pendant sa modification (remplacée par le brouillon). */
  hiddenZoneId?: string | null;
  onMapClick?: (p: LatLng) => void;
  onSelect?: (id: string) => void;
  className?: string;
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const waiting = useRef<((m: maplibregl.Map) => void)[]>([]);
  const markers = useRef<maplibregl.Marker[]>([]);
  const clickRef = useRef(onMapClick);
  const selectRef = useRef(onSelect);
  // Toujours les gestionnaires les plus récents, sans recréer la carte.
  useLayoutEffect(() => {
    clickRef.current = onMapClick;
    selectRef.current = onSelect;
  });
  const fitted = useRef(false);

  // Création de la carte (une seule fois).
  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current,
      style: OSM_STYLE,
      center: center ? [center.lng, center.lat] : [-17.11, 14.77],
      zoom: 15,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      for (const id of ['zones', 'band', 'track', 'draft']) {
        m.addSource(id, { type: 'geojson', data: fc([]) });
      }
      m.addLayer({
        id: 'zones-fill',
        type: 'fill',
        source: 'zones',
        paint: {
          'fill-color': ['match', ['get', 'kind'], 'forbidden', token('alert'), token('ok')],
          'fill-opacity': ['match', ['get', 'kind'], 'forbidden', 0.14, 0.12],
        },
      });
      m.addLayer({
        id: 'zones-line',
        type: 'line',
        source: 'zones',
        filter: ['==', ['get', 'kind'], 'allowed'],
        paint: { 'line-color': token('ok'), 'line-width': 3 },
      });
      m.addLayer({
        id: 'zones-forbidden-line',
        type: 'line',
        source: 'zones',
        filter: ['==', ['get', 'kind'], 'forbidden'],
        paint: { 'line-color': token('alert'), 'line-width': 2.5, 'line-dasharray': [1, 1.5] },
      });
      m.addLayer({
        id: 'band',
        type: 'line',
        source: 'band',
        paint: { 'line-color': token('gold'), 'line-width': 2, 'line-dasharray': [3, 2] },
      });
      m.addLayer({
        id: 'track',
        type: 'line',
        source: 'track',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': token('alert'), 'line-width': 3, 'line-dasharray': [2, 1.5] },
      });
      m.addLayer({
        id: 'draft-fill',
        type: 'fill',
        source: 'draft',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': ['match', ['get', 'kind'], 'forbidden', token('alert'), token('gold')], 'fill-opacity': 0.18 },
      });
      m.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft',
        paint: { 'line-color': token('gold'), 'line-width': 3, 'line-dasharray': [2, 1] },
      });
      m.addLayer({
        id: 'draft-points',
        type: 'circle',
        source: 'draft',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 6, 'circle-color': token('surface'), 'circle-stroke-color': token('gold'), 'circle-stroke-width': 3 },
      });
      ready.current = true;
      for (const fn of waiting.current.splice(0)) fn(m);
    });
    m.on('click', (e: MapMouseEvent) => clickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.current = m;
    return () => {
      ready.current = false;
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Exécute fn quand le style est chargé. */
  const whenReady = (fn: (m: maplibregl.Map) => void) => {
    const m = map.current;
    if (!m) return;
    if (ready.current) fn(m);
    else waiting.current.push(fn);
  };

  // Zones et bande d'avertissement.
  useEffect(() => {
    whenReady((m) => {
      const shown = zones.filter((z) => z.id !== hiddenZoneId);
      (m.getSource('zones') as GeoJSONSource).setData(zoneFeatures(shown));
      (m.getSource('band') as GeoJSONSource).setData(bandFeatures(shown));
    });
  }, [zones, hiddenZoneId]);

  // Cadrage initial : pâturages + bêtes.
  useEffect(() => {
    if (fitted.current) return;
    const pts = [
      ...zones.filter((z) => z.active).flatMap((z) => zoneRing(z)),
      ...animals.flatMap((a) => (a.position ? [a.position] : [])),
    ];
    if (!pts.length) return;
    fitted.current = true;
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const bounds: LngLatBoundsLike = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
    whenReady((m) => m.fitBounds(bounds, { padding: { top: 40, left: 40, right: 110, bottom: 70 }, maxZoom: 17, duration: 0 }));
  }, [zones, animals]);

  // Trajet.
  useEffect(() => {
    whenReady((m) => {
      (m.getSource('track') as GeoJSONSource).setData(
        fc(
          track && track.length > 1
            ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: track.map((p) => [p.lng, p.lat]) } }]
            : [],
        ),
      );
    });
  }, [track]);

  // Brouillon (zone en cours de dessin ou de modification).
  useEffect(() => {
    whenReady((m) => {
      const f: Feature[] = [];
      if (draft && draft.ring.length) {
        const props = { kind: draft.kind };
        if (draft.open || draft.ring.length < 3) {
          if (draft.ring.length > 1) {
            f.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: draft.ring.map((p) => [p.lng, p.lat]) } });
          }
          for (const p of draft.ring) {
            f.push({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
          }
        } else {
          f.push({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [closed(draft.ring)] } });
        }
      }
      (m.getSource('draft') as GeoJSONSource).setData(fc(f));
    });
  }, [draft]);

  // Bêtes : pastilles nommées (HTML, lisibles et cliquables au doigt).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const mk of markers.current) mk.remove();
    markers.current = animals
      .filter((a) => a.position)
      .map((a) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', a.name);
        const selected = a.id === selectedId;
        const color = a.lifeStatus === 'stolen' ? STATUS_COLOR.alert : STATUS_COLOR[a.status];
        el.className = `xs-pin${selected ? ' xs-pin-on' : ''}`;
        el.innerHTML = `<span class="xs-dot" style="background:${color}"></span><span class="xs-name"></span>`;
        el.querySelector('.xs-name')!.textContent = a.name;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          selectRef.current?.(a.id);
        });
        return new maplibregl.Marker({ element: el, anchor: 'left', offset: [-9, 0] })
          .setLngLat([a.position!.lng, a.position!.lat])
          .addTo(m);
      });
  }, [animals, selectedId]);

  // Recentrer sur la bête choisie.
  useEffect(() => {
    const a = animals.find((x) => x.id === selectedId);
    if (a?.position) whenReady((m) => m.easeTo({ center: [a.position!.lng, a.position!.lat], duration: 500 }));
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={box}
      role="application"
      aria-label={label}
      className={`xs-map relative w-full overflow-hidden rounded-lg border border-line ${className} ${
        onMapClick ? '[&_canvas]:cursor-crosshair' : ''
      }`}
    />
  );
}
