import type { AlertSeverity, AlertType, DeviceIssue, DeviceState, ReportPeriod } from '@xellou/shared';
import { api } from './api';
import type { PaymentStatus, Provider } from './billing';

export interface FinanceReport {
  period: ReportPeriod;
  from: string;
  to: string;
  kpis: {
    collectedFcfa: number;
    refundedFcfa: number;
    netFcfa: number;
    confirmedCount: number;
    failedCount: number;
    pendingCount: number;
    successRatePct: number | null;
    mrrFcfa: number;
    /** Dont frais de transfert de propriété (RG‑13). */
    transferFeesFcfa: number;
    subscriptions: Record<'active' | 'overdue' | 'degraded' | 'suspended' | 'none', number>;
  };
  byProvider: Record<Provider, { count: number; fcfa: number }>;
  series: { key: string; wave: number; orange_money: number; refunded: number }[];
  payments: {
    id: string;
    provider: Provider;
    amountFcfa: number;
    status: PaymentStatus;
    days: number | null;
    createdAt: string;
    confirmedAt: string | null;
    farmName: string | null;
    ownerName: string | null;
    transferId: string | null;
  }[];
  totalPayments: number;
}

export interface HealthReport {
  period: ReportPeriod;
  kpis: {
    alerts: number;
    open: number;
    critical: number;
    medianResolutionMin: number | null;
    falseAlarmPct: number | null;
    stolen: number;
    overdueCare: number;
    herd: number;
  };
  byType: Record<AlertType, number>;
  bySeverity: Record<AlertSeverity, number>;
  resolutionMinBySeverity: Record<AlertSeverity, number | null>;
  series: ({ key: string } & Record<AlertSeverity, number>)[];
  alerts: {
    id: string;
    type: AlertType;
    severity: AlertSeverity;
    status: 'new' | 'in_progress' | 'resolved' | 'false_alarm';
    raisedAt: string;
    resolutionMin: number | null;
    animalName: string | null;
    farmName: string;
  }[];
  totalAlerts: number;
}

export interface EquipmentReport {
  period: ReportPeriod;
  kpis: {
    devices: number;
    active: number;
    online: number;
    onlinePct: number | null;
    assigned: number;
    avgBatteryPct: number | null;
    lowBatteryPct: number;
    commandAckPct: number | null;
  };
  byState: Record<DeviceState, number>;
  issues: Record<DeviceIssue, number>;
  commands: Record<string, { total: number; acknowledged: number }>;
  devices: {
    id: string;
    serial: string;
    state: DeviceState;
    online: boolean;
    batteryPct: number | null;
    lastSeenAt: string | null;
    issues: DeviceIssue[];
    animalName: string | null;
    farmName: string | null;
  }[];
  totalDevices: number;
}

/**
 * Télécharge un export CSV de l'API (la route demande la connexion : on passe par le client
 * authentifié puis on remet le fichier au navigateur).
 */
export async function downloadFile(path: string, filename: string) {
  const blob = await api<Blob>(path, { as: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Durée lisible : « 45 min », « 3 h 20 », « 2 j 4 h ». */
export function formatDuration(min: number | null): string {
  if (min === null) return '—';
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  if (h < 24) {
    const m = Math.round(min % 60);
    return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  }
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} j ${h % 24} h` : `${d} j`;
}

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Libellé d'une tranche : « 7 déc. » (jour, semaine) ou « déc. » (mois). */
export function bucketLabel(key: string): string {
  const [, m, d] = key.split('-');
  const month = MONTHS[Number(m) - 1] ?? '';
  return d ? `${Number(d)} ${month}` : month;
}
