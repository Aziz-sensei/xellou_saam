import type { TFunction } from 'i18next';
import type { Me } from './api';
import type { DeviceIssue, DeviceState, Species, TelemetryRange } from '@xellou/shared';

export type CommandType = 'led_on' | 'led_off' | 'voice' | 'sync_zones' | 'sync_config';
export type CommandStatus = 'pending' | 'sent' | 'acknowledged' | 'expired' | 'failed';

export interface Command {
  id: string;
  type: CommandType;
  status: CommandStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Device {
  id: string;
  serial: string;
  radioId: string | null;
  firmware: string;
  simIccid: string | null;
  simActive: boolean;
  state: DeviceState;
  batteryPct: number | null;
  rssi: number | null;
  lastSeenAt: string | null;
  strapOk: boolean;
  claspState: 'locked' | 'open' | 'forced';
  createdAt: string;
  online: boolean;
  issues: DeviceIssue[];
  animal: {
    id: string;
    name: string;
    species: Species;
    since: string;
    farmId: string;
    farmName: string;
    ownerName: string;
  } | null;
}

export interface DeviceDetail extends Device {
  history: {
    id: string;
    startedAt: string;
    endedAt: string | null;
    animalId: string;
    animalName: string;
    farmName: string;
  }[];
  commands: Command[];
  messages: {
    ts: string;
    receivedAt: string;
    lat: number | null;
    lng: number | null;
    tempC: number | null;
    activity: number | null;
    batteryPct: number | null;
    rssi: number | null;
  }[];
}

export interface DevicePage {
  items: Device[];
  total: number;
  byState: Partial<Record<DeviceState, number>>;
}

export interface TelemetrySeries {
  range: TelemetryRange;
  bucketMin: number;
  from: string;
  to: string;
  thresholds: { feverTempC: number; ruminationDropPct: number; immobileActivityMax: number };
  ruminationBaselineMin: number | null;
  points: {
    t: string;
    tempC: number | null;
    tempMaxC: number | null;
    ruminationMin: number | null;
    activity: number | null;
    n: number;
  }[];
  ruminationByDay: { day: string; minutes: number | null; partial: boolean }[];
}

/** Une commande est-elle encore en route vers le collier ? */
export const commandInFlight = (c: Command | undefined) =>
  !!c && (c.status === 'pending' || c.status === 'sent');

/** Gérer le parc (stock, pose, SIM) : super admin et technicien IoT, comme l'API. */
export function canManageFleet(user: Me | null): boolean {
  return user?.role === 'super_admin' || user?.role === 'iot_technician';
}

/** Faire clignoter / sonner : aussi le support. */
export function canCommand(user: Me | null): boolean {
  return canManageFleet(user) || user?.role === 'support';
}

/** « il y a 5 min », « il y a 3 h », « il y a 2 j ». */
export function timeAgo(t: TFunction, iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  const value = min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} j`;
  return t('adm.collars.ago', { value });
}
