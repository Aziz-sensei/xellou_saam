import type { TFunction } from 'i18next';
import type { AlertSeverity, AlertType, Species } from '@xellou/shared';
import type { Place } from './geo';
import { alertText } from './herd';

export type AlertStatus = 'new' | 'in_progress' | 'resolved' | 'false_alarm';

export interface AlertItem {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  raisedAt: string;
  resolvedAt: string | null;
  details: Record<string, unknown> | null;
  lat: number | null;
  lng: number | null;
  animal: { id: string; name: string; species: Species } | null;
  farm: { id: string; name: string; region: string; commune: string | null };
  owner: { id: string; fullName: string; phone?: string | null };
  assignee: { id: string; fullName: string } | null;
  device: { id: string; serial: string } | null;
}

export interface AlertEventItem {
  id: string;
  kind: string;
  note: string | null;
  at: string;
  actor: { fullName: string; staff: boolean } | null;
}

export interface AlertDetail extends AlertItem {
  events: AlertEventItem[];
  position: { ts: string; lat: number; lng: number } | null;
  place: Place | null;
  sent: { channel: string; status: string; count: number }[];
  can: { handle: boolean; acknowledge: boolean; falseAlarm: boolean };
}

export interface SeverityCounts {
  all: number;
  critical: number;
  high: number;
  medium: number;
  info: number;
}

export interface AlertPage {
  items: AlertItem[];
  total: number;
  counts: SeverityCounts;
}

export interface AlertCounts {
  open: SeverityCounts;
  urgentNew: number;
}

/** Ce que pousse le canal temps réel pour une alerte. */
export interface LiveAlert {
  action: 'raised' | 'updated';
  alert: {
    id: string;
    type: AlertType;
    severity: AlertSeverity;
    status: AlertStatus;
    farmId: string;
    farmName: string;
    animalId: string | null;
    animalName: string | null;
    details: Record<string, unknown> | null;
    raisedAt: string;
  };
}

export type NotificationPayload =
  | {
      kind: 'alert';
      alertId: string;
      type: AlertType;
      severity: AlertSeverity;
      animalId: string | null;
      animalName: string | null;
      details: Record<string, unknown> | null;
    }
  | {
      kind: 'reminder';
      label: string;
      stage: 0 | 1 | 7;
      dueAt: string;
      animals: { id: string; name: string }[];
    }
  | {
      kind: 'billing';
      event: 'reminder' | 'received' | 'degraded' | 'suspended';
      daysLeft?: number;
      amountFcfa?: number;
      days?: number;
      paidUntil?: string;
    }
  | {
      kind: 'transfer';
      event: 'offer' | 'completed' | 'cancelled' | 'declined';
      transferId: string;
      animalName: string;
      animalId?: string;
      sellerName?: string;
      feeFcfa?: number;
      role?: 'buyer' | 'seller';
    };

export interface NotificationItem {
  id: string;
  templateKey: string;
  payload: NotificationPayload;
  alertId: string | null;
  createdAt: string;
  readAt: string | null;
  alertStatus?: AlertStatus | null;
}

export const isOpen = (s: AlertStatus) => s === 'new' || s === 'in_progress';
export const severityTone = (s: AlertSeverity) =>
  s === 'critical' || s === 'high' ? 'alert' : s === 'medium' ? 'watch' : 'info';

/** Alerte racontée à l'éleveur, à partir d'une notification ou d'un événement temps réel. */
export function liveAlertText(
  t: TFunction,
  a: { id: string; type: AlertType; severity: AlertSeverity; details: Record<string, unknown> | null; animalName: string | null },
) {
  return alertText(t, a.animalName ?? t('messages.anAnimal'), {
    id: a.id,
    type: a.type,
    severity: a.severity,
    raisedAt: '',
    details: a.details,
  });
}

/** Rappel de soin raconté : « Vaccin PPR dans 7 jours » + noms des bêtes. */
export function reminderText(t: TFunction, p: Extract<NotificationPayload, { kind: 'reminder' }>) {
  const names = p.animals.map((a) => a.name);
  return {
    title: t(`messages.reminder.${p.stage === 0 ? 'today' : p.stage === 1 ? 'tomorrow' : 'week'}`, { label: p.label }),
    detail: names.length > 3 ? t('messages.reminder.many', { names: names.slice(0, 3).join(', '), count: names.length - 3 }) : names.join(', '),
  };
}

/** Bip court à l'arrivée d'une alerte grave (si le navigateur l'autorise). */
export function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.65);
    o.onended = () => void ctx.close();
  } catch {
    /* son bloqué : l'écran rouge suffit */
  }
}
