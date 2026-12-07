import { Injectable, Logger } from '@nestjs/common';
import {
  alertAllowed,
  ALERT_SEVERITY_BY_TYPE,
  type AlertType,
  compareSeverity,
  OPEN_ALERT_STATUSES,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** Alertes de santé : une seule ouverte à la fois par bête, la plus grave (RG-01 à RG-03). */
export const HEALTH_ALERTS: AlertType[] = ['critical_health', 'vet_needed', 'fever', 'rumination_drop'];

export interface RaiseInput {
  type: AlertType;
  farmId: string;
  animalId?: string | null;
  deviceId?: string | null;
  lat?: number | null;
  lng?: number | null;
  details?: Prisma.InputJsonValue;
  at?: Date;
}

/**
 * Création des alertes produites par les colliers (lot 4), diffusées en temps réel
 * et notifiées aux personnes de la ferme (lot 6). Le traitement est dans AlertsService.
 */
@Injectable()
export class AlertRaiser {
  private readonly log = new Logger('Alertes');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Lève une alerte, sauf si une alerte équivalente est déjà ouverte (pas de doublon).
   * Santé : une alerte plus grave que celle déjà ouverte est levée (aggravation), jamais une moins grave.
   * Retourne l'identifiant créé, ou null si rien n'a été levé.
   */
  async raise(input: RaiseInput): Promise<string | null> {
    // Mode réduit (R‑14) : seules les alertes critiques, de position et de collier restent actives.
    const sub = await this.prisma.subscription.findUnique({ where: { farmId: input.farmId }, select: { state: true } });
    if (!alertAllowed(input.type, sub?.state ?? null)) {
      this.log.log(`${input.type} non levée : abonnement en ${sub?.state}`);
      return null;
    }
    const health = HEALTH_ALERTS.includes(input.type);
    const open = await this.prisma.alert.findMany({
      where: {
        status: { in: [...OPEN_ALERT_STATUSES] },
        type: { in: health ? HEALTH_ALERTS : [input.type] },
        ...(input.animalId ? { animalId: input.animalId } : { deviceId: input.deviceId ?? null }),
      },
      select: { severity: true, type: true },
    });
    const severity = ALERT_SEVERITY_BY_TYPE[input.type];
    if (health) {
      if (open.some((a) => a.type === input.type)) return null;
      if (open.some((a) => compareSeverity(a.severity, severity) <= 0)) return null;
    } else if (open.length) {
      return null;
    }
    const at = input.at ?? new Date();
    const alert = await this.prisma.alert.create({
      data: {
        type: input.type,
        severity,
        farmId: input.farmId,
        animalId: input.animalId ?? null,
        deviceId: input.deviceId ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        details: input.details ?? {},
        raisedAt: at,
        events: { create: [{ kind: 'raised', at }] },
      },
      select: { id: true },
    });
    this.log.log(`${input.type} levée (${alert.id})`);
    // Une panne de notification ne doit jamais empêcher l'enregistrement de l'alerte.
    await this.notifications.alertRaised(alert.id).catch((e: unknown) => this.log.error(e));
    return alert.id;
  }

  /** Clôt automatiquement les alertes d'un collier dont la cause a disparu (retour du signal, batterie changée). */
  async autoResolve(deviceId: string, type: AlertType, note: string): Promise<number> {
    const open = await this.prisma.alert.findMany({
      where: { deviceId, type, status: { in: [...OPEN_ALERT_STATUSES] } },
      select: { id: true },
    });
    const now = new Date();
    for (const a of open) {
      await this.prisma.alert.update({
        where: { id: a.id },
        data: {
          status: 'resolved',
          resolvedAt: now,
          events: { create: [{ kind: 'auto_resolved', note, at: now }] },
        },
      });
      await this.notifications.publishAlert(a.id, 'updated').catch(() => undefined);
    }
    return open.length;
  }
}
