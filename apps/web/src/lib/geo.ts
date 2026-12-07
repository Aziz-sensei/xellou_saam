import type { TFunction } from 'i18next';
import type { LatLng, PlaceKind, ZoneKind, ZoneShape } from '@xellou/shared';
import type { AnimalSummary } from './herd';

export interface Place {
  kind: PlaceKind;
  distanceM: number | null;
  zoneName: string | null;
}

export interface Zone {
  id: string;
  farmId: string;
  name: string;
  kind: ZoneKind;
  shape: ZoneShape;
  active: boolean;
  radiusM: number | null;
  center: LatLng | null;
  ring: LatLng[] | null;
  createdAt: string;
}

export interface MapAnimal extends AnimalSummary {
  position: { ts: string; lat: number; lng: number } | null;
  place: Place | null;
}

export interface FarmMapData {
  farm: { id: string; name: string; center: LatLng | null };
  zones: Zone[];
  animals: MapAnimal[];
  canEditZones: boolean;
  canAdjustZones: boolean;
}

export interface Track {
  hours: number;
  points: { ts: string; lat: number; lng: number }[];
}

/** Distance lisible : « 350 m », « 1,8 km ». */
export function distanceText(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

/** « Le lieu en mots » (docs/05, règle 8) : jamais de coordonnées pour l'éleveur. */
export function placeText(t: TFunction, place: Place | null | undefined): string {
  if (!place) return t('place.unknown');
  switch (place.kind) {
    case 'inside':
      return t('place.inside');
    case 'near':
      return t('place.near');
    case 'outside':
      return place.distanceM !== null
        ? t('place.outsideFar', { distance: distanceText(place.distanceM) })
        : t('place.outside');
    case 'forbidden':
      return t('place.forbidden', { zone: place.zoneName ?? '' });
    default:
      return t('place.nozone');
  }
}

export const isAway = (p: Place | null | undefined) => p?.kind === 'outside' || p?.kind === 'forbidden';
