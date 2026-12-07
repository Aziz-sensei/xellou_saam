import { lazy, Suspense, type ComponentProps } from 'react';
import { Skeleton } from '../LoadState';

/** La bibliothèque de carte n'est chargée que sur les écrans qui affichent une carte. */
const FarmMap = lazy(() => import('./FarmMap'));

export function LazyFarmMap(props: ComponentProps<typeof FarmMap>) {
  return (
    <Suspense fallback={<Skeleton rows={3} />}>
      <FarmMap {...props} />
    </Suspense>
  );
}
export type { Draft } from './FarmMap';

const PlacesMap = lazy(() => import('./PlacesMap'));

export function LazyPlacesMap(props: ComponentProps<typeof PlacesMap>) {
  return (
    <Suspense fallback={<Skeleton rows={3} />}>
      <PlacesMap {...props} />
    </Suspense>
  );
}
export type { MapPlace } from './PlacesMap';
