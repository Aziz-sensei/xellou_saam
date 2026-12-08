import type { TFunction } from 'i18next';
import type {
  AlertSeverity,
  AlertType,
  AnimalStatus,
  HealthRecordType,
  LifeStatus,
  Sex,
  Species,
} from '@xellou/shared';

export interface AlertBrief {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  raisedAt: string;
  details: Record<string, unknown> | null;
}

export interface AnimalSummary {
  id: string;
  farmId: string;
  farmName: string;
  name: string;
  species: Species;
  breed: string;
  sex: Sex;
  birthDate: string | null;
  lifeStatus: LifeStatus;
  photoUrl: string | null;
  status: AnimalStatus;
  collar: {
    id: string;
    serial: string;
    batteryPct: number | null;
    rssi: number | null;
    lastSeenAt: string | null;
    online: boolean;
  } | null;
  topAlert: AlertBrief | null;
  openAlertCount: number;
}

export interface HealthRecord {
  id: string;
  type: HealthRecordType;
  label: string;
  doneAt: string | null;
  dueAt: string | null;
  notes: string | null;
}

export interface AnimalDetail extends AnimalSummary {
  position: { ts: string; lat: number; lng: number } | null;
  place: import('./geo').Place | null;
  rfid: string | null;
  valueFcfa: number | null;
  weightKg: number | null;
  sire: { id: string; name: string } | null;
  dam: { id: string; name: string } | null;
  farm: { id: string; name: string; region: string; commune: string | null };
  owner: { id: string; fullName: string; phone: string | null };
  openAlerts: AlertBrief[];
  healthRecords: HealthRecord[];
  transfers: { at: string; from: string; to: string }[];
  /** Code du passeport (vérification publique par code QR). */
  passportCode: string;
  /** Vente en cours (RG‑13) : visible du propriétaire et de l'équipe. */
  pendingTransfer: import('./transfers').PendingTransfer | null;
  canSell: boolean;
  stolenAt: string | null;
  canManage: boolean;
  createdAt: string;
}

export interface Farm {
  id: string;
  name: string;
  region: string;
  commune: string | null;
  ownerName: string;
  isOwner: boolean;
  animalCount: number;
  paidUntil: string | null;
  subscriptionState: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt = (v: number) => String(v).replace('.', ',');

/**
 * Une alerte racontée en une phrase et un détail (règle KISS n°1), avec le nom de la bête.
 * Les phrases évitent « il / elle » : le nom de la bête suffit.
 */
export function alertText(t: TFunction, name: string, alert: AlertBrief) {
  const d = alert.details ?? {};
  const title = t(`issue.${alert.type}.title`, { name });
  let detail: string;
  switch (alert.type) {
    case 'strap_cut': {
      const km = num(d.distanceKm);
      detail =
        km !== null ? t('issue.strap_cut.far', { km: fmt(km) }) : t('issue.strap_cut.detail');
      break;
    }
    case 'fever': {
      const temp = num(d.tempC);
      detail = temp !== null ? t('issue.fever.temp', { temp: fmt(temp) }) : t('issue.fever.detail');
      break;
    }
    case 'rumination_drop': {
      const pct = num(d.ruminationDropPct);
      detail =
        pct !== null ? t('issue.rumination_drop.pct', { pct }) : t('issue.rumination_drop.detail');
      break;
    }
    case 'low_battery': {
      const pct = num(d.batteryPct);
      detail = pct !== null ? t('issue.low_battery.pct', { pct }) : t('issue.low_battery.detail');
      break;
    }
    case 'geofence_exit': {
      const km = num(d.distanceKm);
      detail =
        d.forbidden === true
          ? t('issue.geofence_exit.forbidden', { zone: typeof d.zoneName === 'string' ? d.zoneName : '' })
          : km !== null
            ? t('issue.geofence_exit.far', { km: fmt(km) })
            : t('issue.geofence_exit.detail');
      break;
    }
    case 'offline': {
      const h = num(d.silentHours);
      detail = h !== null ? t('issue.offline.hours', { count: h }) : t('issue.offline.detail');
      break;
    }
    default:
      detail = t(`issue.${alert.type}.detail`);
  }
  return { title, detail };
}

/** Âge lisible : « 8 mois », « 2 ans ». */
export function ageText(t: TFunction, months: number | null): string | null {
  if (months === null) return null;
  return months < 24
    ? t('age.months', { count: months })
    : t('age.years', { count: Math.floor(months / 12) });
}

export function errorMessage(t: TFunction, e: unknown): string {
  const code = (e as { code?: string } | undefined)?.code;
  const status = (e as { status?: number } | undefined)?.status;
  if (code && t(`errors.${code}`, { defaultValue: '' })) return t(`errors.${code}`);
  if (status === 413) return t('errors.photo_too_large');
  if (status === 403) return t('errors.forbidden');
  if (status === 404) return t('errors.not_found');
  if (status === undefined || status === 0) return t('auth.network');
  return t('errors.generic');
}
