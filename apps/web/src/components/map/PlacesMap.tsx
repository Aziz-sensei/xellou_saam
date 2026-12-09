import { useEffect, useLayoutEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { circleRing, type LatLng } from '@xellou/shared';
import { OSM_STYLE } from './FarmMap';
import { token } from '../../lib/tokens';

export interface MapPlace {
  id: string;
  label: string;
  position: LatLng;
  /** vet : vétérinaire partenaire ; off : inactif ; farm : ferme ; draft : en cours de placement. */
  tone: 'vet' | 'off' | 'farm' | 'draft';
  /** Rayon couvert (km), dessiné en cercle. */
  radiusKm?: number;
}

const COLOR = { vet: token('info'), off: token('field'), farm: token('nuit'), draft: token('gold') } as const;

const fc = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });

/**
 * Carte de lieux : vétérinaires avec leur zone couverte, fermes, point en cours de placement.
 * Même fond OpenStreetMap que la carte des fermes ; chargée seulement à l'affichage.
 */
export default function PlacesMap({
  places,
  selectedId,
  onMapClick,
  onSelect,
  className = 'h-[420px]',
  label,
}: {
  places: MapPlace[];
  selectedId?: string | null;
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

  const whenReady = (fn: (m: maplibregl.Map) => void) => {
    if (map.current && ready.current) fn(map.current);
    else waiting.current.push(fn);
  };

  useEffect(() => {
    if (!box.current) return;
    const first = places[0]?.position ?? { lat: 14.79, lng: -16.93 };
    const m = new maplibregl.Map({
      container: box.current,
      style: OSM_STYLE,
      center: [first.lng, first.lat],
      zoom: 10,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      m.addSource('areas', { type: 'geojson', data: fc([]) });
      m.addLayer({
        id: 'areas-fill',
        type: 'fill',
        source: 'areas',
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'on'], 0.16, 0.07] },
      });
      m.addLayer({
        id: 'areas-line',
        type: 'line',
        source: 'areas',
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'on'], 2.5, 1.2], 'line-dasharray': [3, 2] },
      });
      ready.current = true;
      for (const fn of waiting.current.splice(0)) fn(m);
    });
    m.on('click', (e) => clickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    map.current = m;
    // Chargée paresseusement dans une grille : la taille finale arrive après la création.
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      ready.current = false;
      m.remove();
      map.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Zones couvertes.
  useEffect(() => {
    whenReady((m) => {
      (m.getSource('areas') as GeoJSONSource).setData(
        fc(
          places
            .filter((p) => p.radiusKm)
            .map((p) => ({
              type: 'Feature',
              properties: { color: COLOR[p.tone], on: p.id === selectedId || p.tone === 'draft' },
              geometry: {
                type: 'Polygon',
                coordinates: [[...circleRing(p.position, p.radiusKm! * 1000, 72), circleRing(p.position, p.radiusKm! * 1000, 72)[0]!].map((q) => [q.lng, q.lat])],
              },
            })),
        ),
      );
    });
  }, [places, selectedId]);

  // Pastilles nommées (le nom est toujours écrit, la couleur ne suffit jamais).
  useEffect(() => {
    whenReady((m) => {
      for (const mk of markers.current) mk.remove();
      markers.current = places.map((p) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', p.label);
        el.className = `xs-pin${p.id === selectedId ? ' xs-pin-on' : ''}`;
        el.innerHTML = `<span class="xs-dot" style="background:${COLOR[p.tone]}"></span><span class="xs-name"></span>`;
        el.querySelector('.xs-name')!.textContent = p.label;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          selectRef.current?.(p.id);
        });
        return new maplibregl.Marker({ element: el, anchor: 'left', offset: [-9, 0] })
          .setLngLat([p.position.lng, p.position.lat])
          .addTo(m);
      });
      // Cadrage initial : tous les lieux (et leurs zones).
      if (!fitted.current && places.length) {
        fitted.current = true;
        const b = new maplibregl.LngLatBounds();
        for (const p of places) {
          const r = p.radiusKm ? circleRing(p.position, p.radiusKm * 1000, 16) : [p.position];
          for (const q of r) b.extend([q.lng, q.lat]);
        }
        m.fitBounds(b, { padding: { top: 30, left: 30, right: 120, bottom: 30 }, maxZoom: 13, duration: 0 });
      }
    });
  }, [places, selectedId]);

  return <div ref={box} className={`xs-map w-full ${className}`} role="region" aria-label={label} />;
}
