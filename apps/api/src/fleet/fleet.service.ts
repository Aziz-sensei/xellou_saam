import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  deviceIssues,
  type DeviceIssue,
  FLEET_RULES,
  HERD_RULES,
  isCollarOnline,
  type WebCommand,
} from '@xellou/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { CommandType, DeviceState } from '../generated/prisma/enums.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

export interface DeviceInput {
  serial: string;
  radioId?: string | null;
  firmware: string;
  simIccid?: string | null;
}

export interface DeviceUpdate {
  radioId?: string | null;
  firmware?: string;
  simIccid?: string | null;
  /** « active » s'obtient en associant le collier à une bête, pas directement. */
  state?: Exclude<DeviceState, 'active'>;
}

export interface DeviceListQuery {
  q?: string;
  state?: DeviceState;
  issue?: DeviceIssue;
  limit: number;
  offset: number;
}

const NOT_FOUND = () =>
  new NotFoundException({ message: 'Collier introuvable.', code: 'device_not_found' });

const MIN = 60_000;

export const LIST_SELECT = {
  id: true,
  serial: true,
  radioId: true,
  firmware: true,
  simIccid: true,
  simActive: true,
  state: true,
  batteryPct: true,
  rssi: true,
  lastSeenAt: true,
  strapOk: true,
  claspState: true,
  createdAt: true,
  assignments: {
    where: { endedAt: null },
    take: 1,
    select: {
      startedAt: true,
      animal: {
        select: {
          id: true,
          name: true,
          species: true,
          farm: { select: { id: true, name: true, owner: { select: { fullName: true } } } },
        },
      },
    },
  },
} satisfies Prisma.DeviceSelect;

type DeviceRow = Prisma.DeviceGetPayload<{ select: typeof LIST_SELECT }>;

export function deviceOut({ assignments, ...d }: DeviceRow, now: Date, lowBatteryPct: number) {
  const a = assignments[0];
  return {
    ...d,
    online: isCollarOnline(d.lastSeenAt, now),
    issues: deviceIssues(d, now, lowBatteryPct),
    animal: a
      ? {
          id: a.animal.id,
          name: a.animal.name,
          species: a.animal.species,
          since: a.startedAt,
          farmId: a.animal.farm.id,
          farmName: a.animal.farm.name,
          ownerName: a.animal.farm.owner.fullName,
        }
      : null,
  };
}

/** Flotte de colliers (M4, écran A5). */
@Injectable()
export class FleetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async list(query: DeviceListQuery) {
    const q = query.q?.trim();
    const now = new Date();
    const { lowBatteryPct } = await this.settings.get();
    const where: Prisma.DeviceWhereInput = {
      ...(query.state ? { state: query.state } : {}),
      ...(q
        ? {
            OR: [
              { serial: { contains: q, mode: 'insensitive' } },
              { radioId: { contains: q, mode: 'insensitive' } },
              { simIccid: { contains: q } },
              {
                assignments: {
                  some: { endedAt: null, animal: { name: { contains: q, mode: 'insensitive' } } },
                },
              },
            ],
          }
        : {}),
      ...(query.issue ? this.issueWhere(query.issue, now, lowBatteryPct) : {}),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.device.findMany({
        where,
        orderBy: { serial: 'asc' },
        take: query.limit,
        skip: query.offset,
        select: LIST_SELECT,
      }),
      this.prisma.device.count({ where }),
      this.prisma.device.groupBy({ by: ['state'], _count: { _all: true } }),
    ]);
    return {
      items: rows.map((r) => deviceOut(r, now, lowBatteryPct)),
      total,
      byState: Object.fromEntries(counts.map((c) => [c.state, c._count._all])),
    };
  }

  /** Filtre « problème » traduit en requête (mêmes règles que deviceIssues). */
  private issueWhere(issue: DeviceIssue, now: Date, lowBatteryPct: number): Prisma.DeviceWhereInput {
    const active = { state: 'active' as const };
    const cutoff = new Date(now.getTime() - HERD_RULES.collarOfflineAfterMin * MIN);
    switch (issue) {
      case 'strap_cut':
        return { ...active, strapOk: false };
      case 'clasp_forced':
        return { ...active, claspState: 'forced' };
      case 'never_seen':
        return { ...active, lastSeenAt: null };
      case 'offline':
        return { ...active, lastSeenAt: { lt: cutoff } };
      case 'low_battery':
        return { ...active, batteryPct: { lt: lowBatteryPct } };
      case 'sim_suspended':
        return { ...active, simActive: false };
      default:
        return {};
    }
  }

  async get(id: string) {
    const d = await this.prisma.device.findUnique({ where: { id }, select: LIST_SELECT });
    if (!d) throw NOT_FOUND();
    const [history, commands, messages] = await Promise.all([
      this.prisma.deviceAssignment.findMany({
        where: { deviceId: id },
        orderBy: { startedAt: 'desc' },
        take: 20,
        select: {
          id: true,
          startedAt: true,
          endedAt: true,
          animal: { select: { id: true, name: true, farm: { select: { name: true } } } },
        },
      }),
      this.commands(id),
      this.prisma.telemetry.findMany({
        where: { deviceId: id },
        orderBy: { ts: 'desc' },
        take: 20,
        select: {
          ts: true,
          receivedAt: true,
          lat: true,
          lng: true,
          tempC: true,
          activity: true,
          batteryPct: true,
          rssi: true,
        },
      }),
    ]);
    return {
      ...deviceOut(d, new Date(), (await this.settings.get()).lowBatteryPct),
      history: history.map((h) => ({
        id: h.id,
        startedAt: h.startedAt,
        endedAt: h.endedAt,
        animalId: h.animal.id,
        animalName: h.animal.name,
        farmName: h.animal.farm.name,
      })),
      commands,
      messages,
    };
  }

  async create(actor: AuthUser, input: DeviceInput) {
    const d = await this.unique(() =>
      this.prisma.device.create({
        data: {
          serial: input.serial.toUpperCase(),
          radioId: input.radioId || null,
          firmware: input.firmware,
          simIccid: input.simIccid || null,
          state: 'stock',
        },
        select: { id: true },
      }),
    );
    await this.audit(actor, 'device.created', d.id);
    return this.get(d.id);
  }

  async update(actor: AuthUser, id: string, input: DeviceUpdate) {
    const d = await this.prisma.device.findUnique({
      where: { id },
      select: { state: true, assignments: { where: { endedAt: null }, select: { id: true } } },
    });
    if (!d) throw NOT_FOUND();
    // Un collier porté par une bête doit d'abord être retiré avant de changer d'état.
    if (input.state && d.assignments.length) {
      throw new ConflictException({
        message: 'Retirez d’abord le collier de la bête.',
        code: 'device_assigned',
      });
    }
    await this.unique(() =>
      this.prisma.device.update({
        where: { id },
        data: {
          ...(input.radioId !== undefined ? { radioId: input.radioId || null } : {}),
          ...(input.firmware !== undefined ? { firmware: input.firmware } : {}),
          ...(input.simIccid !== undefined ? { simIccid: input.simIccid || null } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
        },
      }),
    );
    await this.audit(actor, input.state ? `device.${input.state}` : 'device.updated', id, {
      fields: Object.keys(input),
    });
    return this.get(id);
  }

  /**
   * Pose d'un collier sur une bête : association datée (n‑n dans le temps).
   * L'ancien collier de la bête, s'il y en a un, est retiré et remis en stock.
   */
  async assign(actor: AuthUser, id: string, animalId: string) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const d = await tx.device.findUnique({
        where: { id },
        select: { state: true, assignments: { where: { endedAt: null }, select: { animalId: true } } },
      });
      if (!d) throw NOT_FOUND();
      if (d.assignments[0]?.animalId === animalId) return;
      if (d.state === 'retired' || d.state === 'maintenance') {
        throw new ConflictException({
          message: 'Ce collier est en réparation ou retiré du service.',
          code: 'device_unavailable',
        });
      }
      if (d.assignments.length) {
        throw new ConflictException({
          message: 'Ce collier est déjà porté par une autre bête.',
          code: 'device_assigned',
        });
      }
      const animal = await tx.animal.findUnique({
        where: { id: animalId },
        select: { lifeStatus: true },
      });
      if (!animal) {
        throw new BadRequestException({ message: 'Bête introuvable.', code: 'animal_not_found' });
      }
      if (animal.lifeStatus === 'sold' || animal.lifeStatus === 'dead') {
        throw new ConflictException({
          message: 'Cette bête n’est plus dans le troupeau.',
          code: 'animal_not_active',
        });
      }
      const previous = await tx.deviceAssignment.findMany({
        where: { animalId, endedAt: null },
        select: { id: true, deviceId: true },
      });
      for (const p of previous) {
        await tx.deviceAssignment.update({ where: { id: p.id }, data: { endedAt: now } });
        await tx.device.update({ where: { id: p.deviceId }, data: { state: 'stock' } });
      }
      await tx.deviceAssignment.create({ data: { deviceId: id, animalId, startedAt: now } });
      await tx.device.update({
        where: { id },
        data: { state: 'active', strapOk: true, claspState: 'locked' },
      });
    });
    await this.audit(actor, 'device.assigned', id, { animalId });
    return this.get(id);
  }

  /** Retrait du collier : l'association est datée et close, le collier revient en stock. */
  async unassign(actor: AuthUser, id: string) {
    const now = new Date();
    const open = await this.prisma.deviceAssignment.findMany({
      where: { deviceId: id, endedAt: null },
      select: { id: true, animalId: true },
    });
    if (!open.length) {
      const exists = await this.prisma.device.count({ where: { id } });
      if (!exists) throw NOT_FOUND();
      return this.get(id);
    }
    await this.prisma.$transaction([
      this.prisma.deviceAssignment.updateMany({
        where: { deviceId: id, endedAt: null },
        data: { endedAt: now },
      }),
      this.prisma.device.update({ where: { id }, data: { state: 'stock' } }),
    ]);
    await this.audit(actor, 'device.unassigned', id, { animalId: open[0]!.animalId });
    return this.get(id);
  }

  /** Suspendre / réactiver la SIM (journalisé : action sensible). */
  async setSim(actor: AuthUser, id: string, active: boolean) {
    const exists = await this.prisma.device.count({ where: { id } });
    if (!exists) throw NOT_FOUND();
    await this.prisma.device.update({ where: { id }, data: { simActive: active } });
    await this.audit(actor, active ? 'device.sim_resumed' : 'device.sim_suspended', id);
    return this.get(id);
  }

  /**
   * Commande envoyée au collier (lumière, haut‑parleur). Elle part au prochain message du collier :
   * l'écran affiche « en attente » jusqu'à l'acquittement.
   */
  async command(actor: AuthUser, id: string, type: WebCommand) {
    const d = await this.prisma.device.findUnique({ where: { id }, select: { state: true } });
    if (!d) throw NOT_FOUND();
    if (d.state !== 'active') {
      throw new ConflictException({
        message: 'Ce collier n’est porté par aucune bête.',
        code: 'device_not_active',
      });
    }
    await this.expireOld(id);
    // Une même commande déjà en attente n'est pas dupliquée (double appui).
    const same = await this.prisma.deviceCommand.findFirst({
      where: { deviceId: id, type, status: 'pending' },
      select: { id: true },
    });
    if (!same) {
      await this.prisma.deviceCommand.create({
        data: {
          deviceId: id,
          type,
          requestedBy: actor.id,
          payload:
            type === 'led_on'
              ? { durationMin: FLEET_RULES.ledDurationMin }
              : type === 'voice'
                ? { clip: 'call' }
                : {},
        },
      });
      await this.audit(actor, `device.command.${type}`, id);
    }
    return this.commands(id);
  }

  /** Colliers en service d'une exploitation (portés par une bête de la ferme). */
  async farmDeviceIds(farmId: string): Promise<string[]> {
    const rows = await this.prisma.device.findMany({
      where: { state: 'active', assignments: { some: { endedAt: null, animal: { farmId } } } },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /**
   * Même commande pour plusieurs colliers (toutes les lumières d'une ferme, nouvelles zones).
   * Une commande identique déjà en attente n'est pas dupliquée. Retourne le nombre de commandes créées.
   */
  async queue(deviceIds: string[], type: CommandType, actorId: string | null, payload: object = {}) {
    if (!deviceIds.length) return 0;
    await this.expireOld();
    const waiting = await this.prisma.deviceCommand.findMany({
      where: { deviceId: { in: deviceIds }, type, status: 'pending' },
      select: { deviceId: true },
    });
    const skip = new Set(waiting.map((w) => w.deviceId));
    const todo = deviceIds.filter((id) => !skip.has(id));
    if (todo.length) {
      await this.prisma.deviceCommand.createMany({
        data: todo.map((deviceId) => ({ deviceId, type, payload, requestedBy: actorId })),
      });
    }
    return todo.length;
  }

  async commands(deviceId: string) {
    await this.expireOld(deviceId);
    return this.prisma.deviceCommand.findMany({
      where: { deviceId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, type: true, status: true, createdAt: true, updatedAt: true },
    });
  }

  /** Commandes jamais acquittées dans le délai : expirées. */
  async expireOld(deviceId?: string) {
    const before = new Date(Date.now() - FLEET_RULES.commandExpireAfterMin * MIN);
    await this.prisma.deviceCommand.updateMany({
      where: {
        ...(deviceId ? { deviceId } : {}),
        status: { in: ['pending', 'sent'] },
        createdAt: { lt: before },
      },
      data: { status: 'expired' },
    });
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        // Selon le pilote, le champ en cause est rangé à différents endroits de « meta ».
        const target = JSON.stringify(e.meta ?? {});
        const field = target.includes('radio')
          ? 'radioId'
          : target.includes('sim')
            ? 'simIccid'
            : 'serial';
        throw new ConflictException({
          message: 'Un autre collier porte déjà cet identifiant.',
          code: 'device_taken',
          errors: [{ field, message: 'Déjà utilisé par un autre collier' }],
        });
      }
      throw e;
    }
  }

  private async audit(actor: AuthUser, action: string, deviceId: string, data?: object) {
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, action, entity: 'device', entityId: deviceId, data: data ?? {} },
    });
  }
}
