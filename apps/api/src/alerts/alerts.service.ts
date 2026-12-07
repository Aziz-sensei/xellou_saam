import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AlertStatus,
  canTransition,
  escalatedSeverity,
  isStaffRole,
  TAMPER_ALERTS,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GeoService } from '../geo/geo.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** Équipe qui traite les alertes. Finance consulte seulement. */
export const ALERT_HANDLERS = ['super_admin', 'support', 'iot_technician'] as const;
export const canHandleAlerts = (u: AuthUser) => (ALERT_HANDLERS as readonly string[]).includes(u.role);

export interface AlertQuery {
  status: 'open' | 'closed' | AlertStatus;
  severity?: 'critical' | 'high' | 'medium' | 'info';
  farmId?: string;
  animalId?: string;
  mine?: boolean;
  q?: string;
  limit: number;
  offset: number;
}

export type AlertAction =
  | { action: 'take' }
  | { action: 'assign'; userId: string }
  | { action: 'comment'; note: string }
  | { action: 'escalate'; note?: string }
  | { action: 'resolve'; note?: string }
  | { action: 'false_alarm'; note?: string }
  | { action: 'reopen'; note?: string }
  | { action: 'acknowledge' };

const NOT_FOUND = () => new NotFoundException({ message: 'Alerte introuvable.', code: 'alert_not_found' });
const FORBIDDEN = () =>
  new ForbiddenException({ message: 'Accès non autorisé pour ce compte.', code: 'forbidden' });

const listSelect = {
  id: true,
  type: true,
  severity: true,
  status: true,
  raisedAt: true,
  resolvedAt: true,
  details: true,
  lat: true,
  lng: true,
  animal: { select: { id: true, name: true, species: true } },
  farm: {
    select: {
      id: true,
      name: true,
      region: true,
      commune: true,
      owner: { select: { id: true, fullName: true, phone: true } },
    },
  },
  assignee: { select: { id: true, fullName: true } },
  device: { select: { id: true, serial: true } },
} satisfies Prisma.AlertSelect;

type ListRow = Prisma.AlertGetPayload<{ select: typeof listSelect }>;

/** Centre d'alertes (M7) : liste, détail, prise en charge, assignation, commentaires, clôture. */
@Injectable()
export class AlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly geo: GeoService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(user: AuthUser, q: AlertQuery) {
    const farmIds = await this.access.farmIdsFor(user);
    const counts = { all: 0, critical: 0, high: 0, medium: 0, info: 0 };
    if (q.farmId && farmIds && !farmIds.includes(q.farmId)) return { items: [], total: 0, counts };
    const base: Prisma.AlertWhereInput = {
      ...(q.farmId ? { farmId: q.farmId } : farmIds ? { farmId: { in: farmIds } } : {}),
      ...(q.animalId ? { animalId: q.animalId } : {}),
      ...(q.mine ? { assigneeId: user.id } : {}),
      status:
        q.status === 'open'
          ? { in: ['new', 'in_progress'] }
          : q.status === 'closed'
            ? { in: ['resolved', 'false_alarm'] }
            : q.status,
      ...(q.q
        ? {
            OR: [
              { animal: { name: { contains: q.q, mode: 'insensitive' } } },
              { device: { serial: { contains: q.q, mode: 'insensitive' } } },
              { farm: { name: { contains: q.q, mode: 'insensitive' } } },
              { farm: { owner: { fullName: { contains: q.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const where = { ...base, ...(q.severity ? { severity: q.severity } : {}) };
    const closed = q.status === 'closed' || q.status === 'resolved' || q.status === 'false_alarm';
    const [rows, total, groups] = await Promise.all([
      this.prisma.alert.findMany({
        where,
        select: listSelect,
        // Ouvertes : la plus grave d'abord, puis la plus récente. Closes : la plus récente d'abord.
        orderBy: closed ? [{ raisedAt: 'desc' }] : [{ severity: 'asc' }, { raisedAt: 'desc' }],
        take: q.limit,
        skip: q.offset,
      }),
      this.prisma.alert.count({ where }),
      this.prisma.alert.groupBy({ by: ['severity'], where: base, _count: { _all: true } }),
    ]);
    for (const g of groups) {
      counts[g.severity] = g._count._all;
      counts.all += g._count._all;
    }
    const staff = isStaffRole(user.role);
    return { items: rows.map((r) => this.out(r, staff)), total, counts };
  }

  /** Compteurs du menu et de la cloche de l'équipe : alertes ouvertes par sévérité. */
  async counts(user: AuthUser) {
    const farmIds = await this.access.farmIdsFor(user);
    const where: Prisma.AlertWhereInput = {
      status: { in: ['new', 'in_progress'] },
      ...(farmIds ? { farmId: { in: farmIds } } : {}),
    };
    const [groups, unassigned] = await Promise.all([
      this.prisma.alert.groupBy({ by: ['severity'], where, _count: { _all: true } }),
      this.prisma.alert.count({ where: { ...where, status: 'new', severity: { in: ['critical', 'high'] } } }),
    ]);
    const open = { all: 0, critical: 0, high: 0, medium: 0, info: 0 };
    for (const g of groups) {
      open[g.severity] = g._count._all;
      open.all += g._count._all;
    }
    return { open, urgentNew: unassigned };
  }

  async get(user: AuthUser, id: string) {
    const row = await this.prisma.alert.findUnique({
      where: { id },
      select: {
        ...listSelect,
        farmId: true,
        animalId: true,
        events: {
          orderBy: { at: 'asc' },
          select: { id: true, kind: true, note: true, at: true, actor: { select: { fullName: true, role: true } } },
        },
      },
    });
    if (!row || !(await this.access.canAccessFarm(user, row.farmId))) throw NOT_FOUND();
    const staff = isStaffRole(user.role);
    const [zones, positions, notifications] = await Promise.all([
      this.geo.zones([row.farmId]),
      row.animalId ? this.geo.lastPositions([row.animalId]) : Promise.resolve(new Map()),
      staff
        ? this.prisma.notification.groupBy({
            by: ['channel', 'status'],
            where: { alertId: id },
            _count: { _all: true },
          })
        : Promise.resolve([]),
    ]);
    const position = row.animalId ? (positions.get(row.animalId) ?? null) : null;
    const member = !staff && (await this.access.canAccessFarm(user, row.farmId));
    const open = row.status === 'new' || row.status === 'in_progress';
    return {
      ...this.out(row, staff),
      events: row.events.map((e) => ({
        id: e.id,
        kind: e.kind,
        note: e.note,
        at: e.at,
        actor: e.actor ? { fullName: e.actor.fullName, staff: isStaffRole(e.actor.role) } : null,
      })),
      position,
      place: this.geo.place(position, zones),
      sent: notifications.map((n) => ({ channel: n.channel, status: n.status, count: n._count._all })),
      can: {
        handle: canHandleAlerts(user),
        acknowledge: member && open && !row.events.some((e) => e.kind === 'acknowledged'),
        falseAlarm: open && (canHandleAlerts(user) || (member && TAMPER_ALERTS.includes(row.type))),
      },
    };
  }

  /** Personnes de l'équipe à qui confier une alerte. */
  assignees() {
    return this.prisma.user.findMany({
      where: { role: { in: [...ALERT_HANDLERS] }, status: 'active' },
      select: { id: true, fullName: true, role: true },
      orderBy: { fullName: 'asc' },
    });
  }

  async act(user: AuthUser, id: string, body: AlertAction) {
    const alert = await this.prisma.alert.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        status: true,
        severity: true,
        farmId: true,
        assigneeId: true,
        events: { where: { kind: 'acknowledged' }, select: { id: true }, take: 1 },
      },
    });
    if (!alert || !(await this.access.canAccessFarm(user, alert.farmId))) throw NOT_FOUND();
    const handler = canHandleAlerts(user);
    const member = !isStaffRole(user.role);

    // Ce que l'éleveur peut faire : « J'ai vu » et « C'est moi qui ai retiré le collier ».
    if (!handler) {
      const allowed =
        member &&
        (body.action === 'acknowledge' ||
          (body.action === 'false_alarm' && TAMPER_ALERTS.includes(alert.type)));
      if (!allowed) throw FORBIDDEN();
    } else if (body.action === 'acknowledge') {
      throw FORBIDDEN();
    }

    const status = alert.status as AlertStatus;
    const move = (to: AlertStatus) => {
      if (!canTransition(status, to)) {
        throw new ConflictException({
          message: 'Cette action n’est plus possible : l’alerte a changé entre-temps.',
          code: 'alert_status_conflict',
        });
      }
      return to;
    };

    const data: Prisma.AlertUpdateInput = {};
    let kind: string = body.action;
    let note: string | null = null;
    switch (body.action) {
      case 'take':
        data.assignee = { connect: { id: user.id } };
        if (status !== 'in_progress') data.status = move('in_progress');
        break;
      case 'assign': {
        const target = await this.prisma.user.findFirst({
          where: { id: body.userId, role: { in: [...ALERT_HANDLERS] }, status: 'active' },
          select: { id: true, fullName: true },
        });
        if (!target) {
          throw new ConflictException({
            message: 'Cette personne ne peut pas traiter les alertes.',
            code: 'assignee_invalid',
            errors: [{ field: 'userId', message: 'Personne introuvable ou sans droit sur les alertes.' }],
          });
        }
        data.assignee = { connect: { id: target.id } };
        if (status === 'new') data.status = move('in_progress');
        note = target.fullName;
        break;
      }
      case 'comment':
        note = body.note;
        break;
      case 'escalate': {
        const next = escalatedSeverity(alert.severity);
        if (next === alert.severity) {
          throw new ConflictException({ message: 'L’alerte est déjà au niveau le plus haut.', code: 'alert_max_severity' });
        }
        data.severity = next;
        note = body.note ?? null;
        break;
      }
      case 'resolve':
      case 'false_alarm':
        data.status = move(body.action === 'resolve' ? 'resolved' : 'false_alarm');
        data.resolvedAt = new Date();
        note =
          body.note ??
          (member && body.action === 'false_alarm' ? 'L’éleveur a retiré le collier lui-même.' : null);
        break;
      case 'reopen':
        data.status = move('in_progress');
        data.resolvedAt = null;
        note = body.note ?? null;
        break;
      case 'acknowledge':
        if (alert.events.length) return this.get(user, id);
        kind = 'acknowledged';
        break;
    }

    await this.prisma.alert.update({
      where: { id },
      data: { ...data, events: { create: [{ kind, note, actorId: user.id }] } },
    });
    if (body.action !== 'comment' && body.action !== 'acknowledge') {
      await this.prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: `alert.${body.action}`,
          entity: 'alert',
          entityId: id,
          data: { from: status, ...(data.status ? { to: data.status as string } : {}), note },
        },
      });
    }
    await this.notifications.publishAlert(id, 'updated');
    return this.get(user, id);
  }

  private out(r: ListRow, staff: boolean) {
    const { farm, ...rest } = r;
    return {
      ...rest,
      farm: { id: farm.id, name: farm.name, region: farm.region, commune: farm.commune },
      owner: { id: farm.owner.id, fullName: farm.owner.fullName, ...(staff ? { phone: farm.owner.phone } : {}) },
      // Les coordonnées restent réservées à l'équipe (l'éleveur voit le lieu en mots).
      ...(staff ? {} : { lat: null, lng: null }),
    };
  }
}
