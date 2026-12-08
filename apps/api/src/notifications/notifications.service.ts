import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  alertSmsText,
  isReduced,
  type AlertSeverity,
  type AlertType,
  groupedSmsText,
  NOTIFICATION_RULES,
  reminderSmsText,
  reminderStage,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SMS_PROVIDER, type SmsProvider } from '../auth/sms.provider.js';
import { RealtimeService, rooms } from '../realtime/realtime.service.js';
import { VetsService } from '../vets/vets.service.js';
import { formatSenegalPhone } from '@xellou/shared';

/** Ce que reçoit le navigateur pour une alerte (salons de la ferme et de l'équipe). */
export interface AlertBriefOut {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  status: string;
  farmId: string;
  farmName: string;
  animalId: string | null;
  animalName: string | null;
  details: Prisma.JsonValue;
  raisedAt: Date;
}

const DAY = 86_400_000;

/**
 * Notifications (M10, docs/02 §7) : chaque alerte produit une notification dans l'application
 * pour les personnes de la ferme, et un SMS selon sa sévérité. Les SMS en attente d'une même
 * personne partent ensemble (un seul SMS pour plusieurs sorties de zone simultanées).
 * Journal d'envoi : table notifications (en attente → envoyé / échec).
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger('Notifications');

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    private readonly vets: VetsService,
  ) {}

  // ───────────── alertes ─────────────

  async brief(alertId: string): Promise<AlertBriefOut | null> {
    const a = await this.prisma.alert.findUnique({
      where: { id: alertId },
      select: {
        id: true,
        type: true,
        severity: true,
        status: true,
        farmId: true,
        farm: { select: { name: true } },
        animalId: true,
        animal: { select: { name: true } },
        details: true,
        raisedAt: true,
      },
    });
    if (!a) return null;
    const { farm, animal, ...rest } = a;
    return { ...rest, farmName: farm.name, animalName: animal?.name ?? null };
  }

  /** Diffuse le changement d'une alerte (levée, prise en charge, close…) à la ferme et à l'équipe. */
  async publishAlert(alertId: string, action: 'raised' | 'updated'): Promise<void> {
    const alert = await this.brief(alertId);
    if (!alert) return;
    await this.realtime.publish('alert', [rooms.farm(alert.farmId), rooms.staff], { action, alert });
  }

  /** Une alerte vient d'être levée : temps réel, notifications, SMS. */
  async alertRaised(alertId: string): Promise<void> {
    const a = await this.prisma.alert.findUnique({
      where: { id: alertId },
      select: {
        id: true,
        type: true,
        severity: true,
        farmId: true,
        animalId: true,
        animal: { select: { name: true } },
        details: true,
        lat: true,
        lng: true,
      },
    });
    if (!a) return;
    await this.publishAlert(a.id, 'raised');
    const channels = NOTIFICATION_RULES.channels[a.severity];
    const details = (a.details ?? {}) as Record<string, unknown>;
    let text = alertSmsText({
      type: a.type,
      animalName: a.animal?.name ?? null,
      details,
      lat: a.lat,
      lng: a.lng,
    });
    // RG‑03 / B7 : maladie grave → le vétérinaire disponible le plus indiqué est proposé tout de suite.
    let vet: { id: string; fullName: string; phone: string } | null = null;
    if (a.type === 'critical_health' || a.type === 'vet_needed') {
      const best = await this.vets.best(a.farmId).catch(() => null);
      if (best) {
        vet = { id: best.id, fullName: best.fullName, phone: best.phone };
        text += ` Vétérinaire disponible : ${best.fullName}, ${formatSenegalPhone(best.phone)}.`;
        await this.prisma.alertEvent.create({
          data: {
            alertId: a.id,
            kind: 'vet_suggested',
            note: `${best.fullName}${best.distanceKm !== null ? ` — ${String(best.distanceKm).replace('.', ',')} km` : ''}`,
          },
        });
      }
    }
    for (const u of await this.farmPeople(a.farmId)) {
      const payload = {
        kind: 'alert',
        alertId: a.id,
        type: a.type,
        severity: a.severity,
        animalId: a.animalId,
        animalName: a.animal?.name ?? null,
        details: details as Prisma.InputJsonValue,
        ...(vet ? { vet } : {}),
      };
      if (channels.includes('in_app')) {
        await this.inApp(u.id, u.language, `alert.${a.type}`, payload, a.id);
      }
      if (channels.includes('sms')) {
        await this.prisma.notification.create({
          data: {
            userId: u.id,
            channel: 'sms',
            templateKey: `alert.${a.type}`,
            language: u.language,
            alertId: a.id,
            // Les SMS en wolof, pulaar et sérère attendent les textes des locuteurs natifs : français en attendant.
            payload: { text, smsLanguage: 'fr' },
          },
        });
      }
    }
    // Critique (vol, santé grave) : le SMS part tout de suite, sans attendre le regroupement.
    if (a.severity === 'critical' && channels.includes('sms')) await this.flushSms();
  }

  // ───────────── SMS ─────────────

  /** Envoie les SMS en attente, un seul par personne (regroupement). Retourne le nombre de SMS envoyés. */
  async flushSms(): Promise<number> {
    const queued = await this.prisma.notification.findMany({
      where: { channel: 'sms', status: 'queued' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, userId: true, payload: true, user: { select: { phone: true, status: true } } },
      take: 500,
    });
    const byUser = new Map<string, typeof queued>();
    for (const n of queued) byUser.set(n.userId, [...(byUser.get(n.userId) ?? []), n]);
    let sent = 0;
    for (const list of byUser.values()) {
      const ids = list.map((n) => n.id);
      // Réservation : une autre instance ne renverra pas ces SMS.
      const claimed = await this.prisma.notification.updateMany({
        where: { id: { in: ids }, status: 'queued' },
        data: { status: 'sent', sentAt: new Date() },
      });
      if (claimed.count !== ids.length) continue;
      const user = list[0]!.user;
      const texts = list.map((n) => String((n.payload as { text?: unknown } | null)?.text ?? '')).filter(Boolean);
      try {
        if (!user.phone || user.status !== 'active' || !texts.length) throw new Error('pas de numéro actif');
        await this.sms.send(user.phone, groupedSmsText(texts));
        sent++;
      } catch (e) {
        this.log.warn(`SMS non envoyé : ${(e as Error).message}`);
        await this.prisma.notification.updateMany({
          where: { id: { in: ids } },
          data: { status: 'failed', sentAt: null },
        });
      }
    }
    return sent;
  }

  // ───────────── rappels de soins (RG‑14) ─────────────

  /**
   * Rappels J‑7, J‑1, J0 des soins prévus au carnet (vaccin, vermifuge…). Une notification
   * et un SMS par ferme, par soin et par étape, regroupant les bêtes concernées ; jamais deux fois.
   */
  async remind(now = new Date()): Promise<number> {
    const today = new Date(Math.floor(now.getTime() / DAY) * DAY);
    const records = await this.prisma.healthRecord.findMany({
      where: {
        doneAt: null,
        dueAt: { gte: today, lt: new Date(today.getTime() + 8 * DAY) },
        animal: { lifeStatus: 'active' },
      },
      select: {
        id: true,
        label: true,
        dueAt: true,
        animal: { select: { id: true, name: true, farmId: true } },
      },
      orderBy: [{ dueAt: 'asc' }, { animal: { name: 'asc' } }],
    });
    const groups = new Map<
      string,
      { farmId: string; label: string; stage: number; dueAt: Date; animals: { id: string; name: string }[] }
    >();
    for (const r of records) {
      const stage = reminderStage(r.dueAt!, now);
      if (stage === null) continue;
      const day = r.dueAt!.toISOString().slice(0, 10);
      const key = `${r.animal.farmId}:${r.label.trim().toLowerCase()}:${day}:J${stage}`;
      const g = groups.get(key) ?? {
        farmId: r.animal.farmId,
        label: r.label.trim(),
        stage,
        dueAt: r.dueAt!,
        animals: [],
      };
      g.animals.push({ id: r.animal.id, name: r.animal.name });
      groups.set(key, g);
    }
    // Mode réduit (R‑14) : les rappels de soins sont en pause.
    const farmIds = [...new Set([...groups.values()].map((g) => g.farmId))];
    const reduced = new Set(
      (
        await this.prisma.subscription.findMany({
          where: { farmId: { in: farmIds }, state: { in: ['degraded', 'suspended'] } },
          select: { farmId: true },
        })
      ).map((s) => s.farmId),
    );
    let created = 0;
    for (const [key, g] of groups) {
      if (reduced.has(g.farmId)) continue;
      for (const u of await this.farmPeople(g.farmId)) {
        const done = await this.prisma.notification.findFirst({
          where: { userId: u.id, channel: 'in_app', templateKey: 'reminder', payload: { path: ['key'], equals: key } },
          select: { id: true },
        });
        if (done) continue;
        const payload = {
          kind: 'reminder',
          key,
          label: g.label,
          stage: g.stage,
          dueAt: g.dueAt.toISOString(),
          animals: g.animals,
        };
        await this.inApp(u.id, u.language, 'reminder', payload);
        await this.prisma.notification.create({
          data: {
            userId: u.id,
            channel: 'sms',
            templateKey: 'reminder',
            language: u.language,
            payload: {
              key,
              text: reminderSmsText(g.label, g.stage as 0 | 1 | 7, g.animals.map((a) => a.name)),
              smsLanguage: 'fr',
            },
          },
        });
        created++;
      }
    }
    return created;
  }

  // ───────────── abonnement (M9) ─────────────

  /**
   * Message dans l'application et SMS au propriétaire d'une ferme (abonnement, paiements).
   * Avec `key`, jamais envoyé deux fois. Retourne true si un message a été créé.
   */
  async toFarmOwner(
    farmId: string,
    templateKey: string,
    payload: Record<string, Prisma.InputJsonValue | null>,
    smsText: string | null,
    key?: string,
  ): Promise<boolean> {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { owner: { select: { id: true, language: true, status: true } } },
    });
    const u = farm?.owner;
    if (!u) return false;
    return this.toUser(u.id, templateKey, { ...payload, farmId }, smsText, key);
  }

  /** Message dans l'application (+ SMS) à une personne ; avec `key`, jamais deux fois. */
  async toUser(
    userId: string,
    templateKey: string,
    payload: Record<string, Prisma.InputJsonValue | null>,
    smsText: string | null,
    key?: string,
  ): Promise<boolean> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, language: true, status: true },
    });
    if (!u || u.status !== 'active') return false;
    if (key) {
      const done = await this.prisma.notification.findFirst({
        where: { userId: u.id, channel: 'in_app', templateKey, payload: { path: ['key'], equals: key } },
        select: { id: true },
      });
      if (done) return false;
    }
    const full = { ...payload, ...(key ? { key } : {}) } as Prisma.InputJsonValue;
    await this.inApp(u.id, u.language, templateKey, full);
    if (smsText) {
      await this.prisma.notification.create({
        data: {
          userId: u.id,
          channel: 'sms',
          templateKey,
          language: u.language,
          payload: { ...(key ? { key } : {}), text: smsText, smsLanguage: 'fr' },
        },
      });
    }
    return true;
  }

  // ───────────── centre de notifications (B9) ─────────────

  async list(userId: string, limit: number) {
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, channel: 'in_app' },
        orderBy: { createdAt: 'desc' },
        take: limit,
        select: { id: true, templateKey: true, payload: true, alertId: true, createdAt: true, readAt: true },
      }),
      this.unread(userId),
    ]);
    // État actuel des alertes liées (une alerte close n'est plus « à traiter »).
    const alertIds = items.map((n) => n.alertId).filter((x): x is string => !!x);
    const statuses = new Map(
      (
        await this.prisma.alert.findMany({ where: { id: { in: alertIds } }, select: { id: true, status: true } })
      ).map((a) => [a.id, a.status]),
    );
    return {
      unread,
      items: items.map((n) => ({ ...n, alertStatus: n.alertId ? (statuses.get(n.alertId) ?? null) : null })),
    };
  }

  unread(userId: string) {
    return this.prisma.notification.count({ where: { userId, channel: 'in_app', readAt: null } });
  }

  async markRead(userId: string, ids?: string[]) {
    const r = await this.prisma.notification.updateMany({
      where: { userId, channel: 'in_app', readAt: null, ...(ids ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return { updated: r.count, unread: await this.unread(userId) };
  }

  // ───────────── outils ─────────────

  /** Propriétaire et membres actifs d'une ferme. */
  private async farmPeople(farmId: string) {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: {
        owner: { select: { id: true, language: true, status: true } },
        members: { select: { user: { select: { id: true, language: true, status: true } } } },
      },
    });
    if (!farm) return [];
    const all = [farm.owner, ...farm.members.map((m) => m.user)].filter((u) => u.status === 'active');
    return [...new Map(all.map((u) => [u.id, u])).values()];
  }

  private async inApp(
    userId: string,
    language: Prisma.NotificationCreateInput['language'],
    templateKey: string,
    payload: Prisma.InputJsonValue,
    alertId?: string,
  ) {
    const n = await this.prisma.notification.create({
      data: {
        userId,
        channel: 'in_app',
        templateKey,
        language,
        payload,
        alertId: alertId ?? null,
        status: 'delivered',
        sentAt: new Date(),
      },
      select: { id: true, templateKey: true, payload: true, alertId: true, createdAt: true, readAt: true },
    });
    await this.realtime.publish('notification', [rooms.user(userId)], n);
  }
}
