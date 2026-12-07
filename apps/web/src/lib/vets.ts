import type { TFunction } from 'i18next';
import type { LatLng, VetAvailability, VetSlot } from '@xellou/shared';

export interface Vet {
  id: string;
  fullName: string;
  clinic: string;
  specialty: string | null;
  phone: string;
  whatsapp: string | null;
  location: LatLng;
  coverageKm: number;
  languages: string[];
  rating: number | null;
  responseMin: number | null;
  nightDuty: boolean;
  isPartner: boolean;
  feeFcfa: number | null;
  schedules: VetSlot[];
  availability: VetAvailability;
}

export interface NearbyVet extends Vet {
  distanceKm: number | null;
  covers: boolean;
  available: boolean;
}

export interface VetDirectory {
  items: Vet[];
  partners: number;
  onDutyTonight: number;
}

const LANG_ORDER = ['wo', 'ff', 'srr', 'fr'];

export const initials = (name: string) =>
  name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

export function languagesText(t: TFunction, langs: string[]) {
  return [...langs]
    .sort((a, b) => LANG_ORDER.indexOf(a) - LANG_ORDER.indexOf(b))
    .map((l) => t(`vets.lang.${l}`))
    .join(', ');
}

/** « Ouvert maintenant », « De garde cette nuit », « Fermé · ouvre demain à 8 h ». */
export function availabilityText(t: TFunction, a: VetAvailability, now = new Date()): string {
  if (a.state === 'open') return t('vets.open');
  if (a.state === 'on_duty') return t('vets.onDuty');
  if (!a.opensAt) return t('vets.closed');
  const time = a.opensAt.time.replace(/^0/, '').replace(':00', ' h').replace(':', ' h ');
  const today = now.getUTCDay();
  const when =
    a.opensAt.weekday === today
      ? t('vets.today')
      : a.opensAt.weekday === (today + 1) % 7
        ? t('vets.tomorrow')
        : t(`vets.weekday.${a.opensAt.weekday}`);
  return t('vets.opens', { when, time });
}

export const km = (v: number) => (v < 10 ? v.toFixed(1) : Math.round(v).toString()).replace('.', ',');

/** Liens qui ouvrent le téléphone, WhatsApp ou la route (sans application à installer). */
export const telLink = (phone: string) => `tel:${phone}`;
export const whatsappLink = (phone: string, text?: string) =>
  `https://wa.me/${phone.replace(/^\+/, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const directionsLink = (to: LatLng, from?: LatLng | null) =>
  `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${
    from ? `${from.lat}%2C${from.lng}` : ''
  }%3B${to.lat}%2C${to.lng}`;
