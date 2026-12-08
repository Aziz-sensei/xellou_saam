import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AlertType,
  animalStatusFrom,
  compareSeverity,
  HERD_RULES,
  isCollarOnline,
  isStaffRole,
  maskSenegalPhone,
  OPEN_ALERT_STATUSES,
} from '@xellou/shared';
import { Prisma } from '../generated/prisma/client.js';
import type {
  AnimalLifeStatus,
  HealthRecordType,
  Sex,
  Species,
} from '../generated/prisma/enums.js';
import { AccessService } from '../access/access.service.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { sniffImage, StorageService } from '../storage/storage.service.js';
import { GeoService } from '../geo/geo.service.js';

export interface AnimalInput {
  name: string;
  species: Species;
  breed: string;
  sex: Sex;
  birthDate?: Date | null;
  rfid?: string | null;
  valueFcfa?: number | null;
  weightKg?: number | null;
  sireId?: string | null;
  damId?: string | null;
}

export interface ListQuery {
  farmId?: string;
  q?: string;
  species?: Species;
  /** « all » = tous les statuts ; par défaut, les bêtes vendues ou mortes sont masquées. */
  lifeStatus?: AnimalLifeStatus | 'all';
  limit: number;
  offset: number;
}

export interface HealthRecordInput {
  type: HealthRecordType;
  label: string;
  doneAt?: Date | null;
  dueAt?: Date | null;
  notes?: string | null;
}

const NOT_FOUND = () =>
  new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });

/** Données lues pour calculer l'état d'une bête (alertes ouvertes + collier actuel). */
const SUMMARY_INCLUDE = {
  farm: { select: { id: true, name: true } },
  assignments: {
    where: { endedAt: null },
    take: 1,
    select: {
      device: {
        select: { id: true, serial: true, batteryPct: true, rssi: true, lastSeenAt: true },
      },
    },
  },
  alerts: {
    where: { status: { in: [...OPEN_ALERT_STATUSES] } },
    select: { id: true, type: true, severity: true, raisedAt: true, details: true },
  },
} satisfies Prisma.AnimalInclude;

type AnimalWithSummary = Prisma.AnimalGetPayload<{ include: typeof SUMMARY_INCLUDE }>;

/** Adresse de la photo servie par l'API ; le paramètre v change à chaque nouvelle photo (cache). */
function photoPath(a: { id: string; photoUrl: string | null }) {
  if (!a.photoUrl) return null;
  const v = a.photoUrl.split('/').pop()?.slice(0, 8) ?? '';
  return `/animals/${a.id}/photo?v=${v}`;
}

function toSummary(a: AnimalWithSummary, now: Date) {
  const device = a.assignments[0]?.device ?? null;
  const online = isCollarOnline(device?.lastSeenAt, now);
  const alerts = [...a.alerts].sort(
    (x, y) =>
      compareSeverity(x.severity, y.severity) || y.raisedAt.getTime() - x.raisedAt.getTime(),
  );
  return {
    id: a.id,
    farmId: a.farm.id,
    farmName: a.farm.name,
    name: a.name,
    species: a.species,
    breed: a.breed,
    sex: a.sex,
    birthDate: a.birthDate,
    lifeStatus: a.lifeStatus,
    photoUrl: photoPath(a),
    /** État vu par l'éleveur : urgent, à surveiller, va bien, pas de signal. */
    status: animalStatusFrom(
      alerts.map((x) => x.type as AlertType),
      online,
    ),
    collar: device
      ? {
          id: device.id,
          serial: device.serial,
          batteryPct: device.batteryPct,
          rssi: device.rssi,
          lastSeenAt: device.lastSeenAt,
          online,
        }
      : null,
    topAlert: alerts[0] ?? null,
    openAlertCount: alerts.length,
  };
}

export type AnimalSummary = ReturnType<typeof toSummary>;

@Injectable()
export class AnimalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly storage: StorageService,
    private readonly geo: GeoService,
  ) {}

  async list(user: AuthUser, query: ListQuery): Promise<{ items: AnimalSummary[]; total: number }> {
    const scope = await this.access.farmIdsFor(user);
    if (query.farmId && scope !== null && !scope.includes(query.farmId)) {
      return { items: [], total: 0 };
    }
    const q = query.q?.trim();
    const where: Prisma.AnimalWhereInput = {
      ...(scope !== null ? { farmId: { in: scope } } : {}),
      ...(query.farmId ? { farmId: query.farmId } : {}),
      ...(query.species ? { species: query.species } : {}),
      ...(query.lifeStatus === 'all'
        ? {}
        : query.lifeStatus
          ? { lifeStatus: query.lifeStatus }
          : { lifeStatus: { in: ['active', 'stolen'] } }),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { rfid: { contains: q } },
              { breed: { contains: q, mode: 'insensitive' } },
              { farm: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.animal.findMany({
        where,
        include: SUMMARY_INCLUDE,
        orderBy: [{ name: 'asc' }],
        take: query.limit,
        skip: query.offset,
      }),
      this.prisma.animal.count({ where }),
    ]);
    const now = new Date();
    return { items: rows.map((a) => toSummary(a, now)), total };
  }

  /** Passeport complet d'une bête (identité, filiation, propriété, carnet, alertes). */
  async get(user: AuthUser, id: string) {
    const a = await this.prisma.animal.findUnique({
      where: { id },
      include: {
        ...SUMMARY_INCLUDE,
        farm: {
          select: {
            id: true,
            name: true,
            region: true,
            commune: true,
            ownerId: true,
            owner: { select: { id: true, fullName: true, phone: true } },
          },
        },
        sire: { select: { id: true, name: true } },
        dam: { select: { id: true, name: true } },
        healthRecords: {
          orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { doneAt: 'desc' }],
          select: { id: true, type: true, label: true, doneAt: true, dueAt: true, notes: true },
        },
        transfers: {
          where: { status: 'completed' },
          orderBy: { completedAt: 'desc' },
          select: {
            at: true,
            completedAt: true,
            fromUser: { select: { fullName: true } },
            toUser: { select: { fullName: true } },
          },
        },
      },
    });
    if (!a || !(await this.access.canAccessFarm(user, a.farmId))) throw NOT_FOUND();
    const stolenEvent =
      a.lifeStatus === 'stolen'
        ? await this.prisma.auditLog.findFirst({
            where: { entity: 'animal', entityId: a.id, action: 'animal.declared_stolen' },
            orderBy: { at: 'desc' },
            select: { at: true },
          })
        : null;
    const summary = toSummary(a as unknown as AnimalWithSummary, new Date());
    const [positions, zones] = await Promise.all([
      this.geo.lastPositions([a.id]),
      this.geo.zones([a.farmId]),
    ]);
    const position = positions.get(a.id) ?? null;
    const staff = isStaffRole(user.role);
    const isOwner = a.farm.ownerId === user.id;
    // Vente en cours (RG‑13) : visible du propriétaire et de l'équipe, pas des membres de la ferme.
    const pending =
      isOwner || staff
        ? await this.prisma.ownershipTransfer.findFirst({
            where: { animalId: a.id, status: 'pending', expiresAt: { gte: new Date() } },
            select: { id: true, feeFcfa: true, at: true, expiresAt: true, toUser: { select: { fullName: true, phone: true } } },
          })
        : null;
    return {
      ...summary,
      /** Dernière position connue et « lieu en mots » (dans le pâturage, hors zone à 1,8 km…). */
      position,
      place: this.geo.place(position, zones),
      rfid: a.rfid,
      valueFcfa: a.valueFcfa,
      weightKg: a.weightKg === null ? null : Number(a.weightKg),
      sire: a.sire,
      dam: a.dam,
      farm: {
        id: a.farm.id,
        name: a.farm.name,
        region: a.farm.region,
        commune: a.farm.commune,
      },
      owner: {
        id: a.farm.owner.id,
        fullName: a.farm.owner.fullName,
        // Le numéro du propriétaire n'est montré qu'à l'équipe et au propriétaire lui-même.
        phone: staff || a.farm.ownerId === user.id ? a.farm.owner.phone : null,
      },
      openAlerts: [...a.alerts].sort((x, y) => compareSeverity(x.severity, y.severity)),
      healthRecords: a.healthRecords,
      /** Code imprimé sur le passeport et lu par le code QR (vérification publique). */
      passportCode: a.passportCode,
      pendingTransfer: pending
        ? {
            id: pending.id,
            feeFcfa: pending.feeFcfa,
            at: pending.at,
            expiresAt: pending.expiresAt,
            buyerName: pending.toUser.fullName,
            buyerPhone: pending.toUser.phone ? maskSenegalPhone(pending.toUser.phone) : null,
          }
        : null,
      /** Seul le propriétaire vend une bête présente au troupeau. */
      canSell: isOwner && a.lifeStatus === 'active',
      transfers: a.transfers.map((t) => ({
        at: t.completedAt ?? t.at,
        from: t.fromUser.fullName,
        to: t.toUser.fullName,
      })),
      stolenAt: stolenEvent?.at ?? null,
      canManage: await this.access.canManageFarm(user, a.farmId),
      createdAt: a.createdAt,
    };
  }

  async create(user: AuthUser, farmId: string | undefined, input: AnimalInput) {
    const targetFarm = farmId ?? (await this.defaultFarm(user));
    if (!targetFarm || !(await this.access.canManageFarm(user, targetFarm))) {
      throw new ForbiddenException({
        message: 'Vous ne pouvez pas ajouter de bête à cette exploitation.',
        code: 'forbidden',
      });
    }
    await this.checkParents(targetFarm, input.sireId, input.damId);
    const animal = await this.write(() =>
      this.prisma.animal.create({
        data: {
          farmId: targetFarm,
          ...(this.fields(input) as Omit<Prisma.AnimalUncheckedCreateInput, 'farmId'>),
        },
        select: { id: true },
      }),
    );
    await this.audit(user, 'animal.created', animal.id, { name: input.name });
    return this.get(user, animal.id);
  }

  async update(user: AuthUser, id: string, input: Partial<AnimalInput>) {
    const a = await this.manageable(user, id);
    await this.checkParents(a.farmId, input.sireId, input.damId, id);
    await this.write(() =>
      this.prisma.animal.update({
        where: { id },
        data: this.fields(input) as Prisma.AnimalUncheckedUpdateInput,
      }),
    );
    await this.audit(user, 'animal.updated', id, { fields: Object.keys(input) });
    return this.get(user, id);
  }

  async setPhoto(user: AuthUser, id: string, file: { buffer: Buffer; size: number } | undefined) {
    const a = await this.manageable(user, id);
    if (!file?.buffer?.length) {
      throw new BadRequestException({ message: 'Aucune photo reçue.', code: 'photo_missing' });
    }
    if (file.size > HERD_RULES.photoMaxBytes) {
      throw new BadRequestException({
        message: 'Photo trop lourde (5 Mo maximum).',
        code: 'photo_too_large',
      });
    }
    const type = sniffImage(file.buffer);
    if (!type) {
      throw new BadRequestException({
        message: 'Format non reconnu : photo JPEG, PNG ou WebP attendue.',
        code: 'photo_invalid',
      });
    }
    const key = await this.storage.saveImage('animals', type, file.buffer);
    await this.prisma.animal.update({ where: { id }, data: { photoUrl: key } });
    if (a.photoUrl) await this.storage.remove(a.photoUrl).catch(() => undefined);
    await this.audit(user, 'animal.photo_updated', id);
    return { photoUrl: photoPath({ id, photoUrl: key }) };
  }

  async photo(user: AuthUser, id: string) {
    const a = await this.prisma.animal.findUnique({
      where: { id },
      select: { farmId: true, photoUrl: true },
    });
    if (!a?.photoUrl || !(await this.access.canAccessFarm(user, a.farmId))) throw NOT_FOUND();
    const file = await this.storage.read(a.photoUrl);
    if (!file) throw NOT_FOUND();
    return file;
  }

  /**
   * RG-12 : déclaration de vol. Ouverte au propriétaire, aux membres de la ferme et à l'équipe :
   * en cas de vol, chaque minute compte. Tracée dans le journal d'audit.
   */
  async declareStolen(user: AuthUser, id: string) {
    const a = await this.readable(user, id);
    if (a.lifeStatus !== 'active') {
      throw new ConflictException({
        message: 'Cette bête est déjà déclarée volée, vendue ou morte.',
        code: 'animal_not_active',
      });
    }
    await this.prisma.animal.update({ where: { id }, data: { lifeStatus: 'stolen' } });
    await this.audit(user, 'animal.declared_stolen', id);
    // Une bête volée ne peut pas changer de propriétaire : la vente en cours est annulée (RG‑12 / RG‑13).
    await this.prisma.ownershipTransfer.updateMany({
      where: { animalId: id, status: 'pending' },
      data: { status: 'cancelled', closedAt: new Date() },
    });
    // Trace dans les alertes de sabotage ouvertes : l'équipe voit que l'éleveur a déclaré le vol.
    const open = await this.prisma.alert.findMany({
      where: { animalId: id, type: { in: ['strap_cut', 'clasp_forced'] }, status: { in: ['new', 'in_progress'] } },
      select: { id: true },
    });
    if (open.length) {
      await this.prisma.alertEvent.createMany({
        data: open.map((a) => ({ alertId: a.id, kind: 'stolen_declared', actorId: user.id })),
      });
    }
    return this.get(user, id);
  }

  async markRecovered(user: AuthUser, id: string) {
    const a = await this.readable(user, id);
    if (a.lifeStatus !== 'stolen') {
      throw new ConflictException({
        message: 'Cette bête n’est pas déclarée volée.',
        code: 'animal_not_stolen',
      });
    }
    await this.prisma.animal.update({ where: { id }, data: { lifeStatus: 'active' } });
    await this.audit(user, 'animal.recovered', id);
    return this.get(user, id);
  }

  async addHealthRecord(user: AuthUser, id: string, input: HealthRecordInput) {
    await this.readable(user, id);
    const doneAt = input.doneAt ?? (input.dueAt ? null : new Date());
    const record = await this.prisma.healthRecord.create({
      data: {
        animalId: id,
        type: input.type,
        label: input.label.trim(),
        doneAt,
        dueAt: input.dueAt ?? null,
        notes: input.notes?.trim() || null,
      },
      select: { id: true, type: true, label: true, doneAt: true, dueAt: true, notes: true },
    });
    await this.audit(user, 'animal.health_record_added', id, { type: input.type });
    return record;
  }

  // ───────────── outils ─────────────

  private async readable(user: AuthUser, id: string) {
    const a = await this.prisma.animal.findUnique({
      where: { id },
      select: { id: true, farmId: true, lifeStatus: true, photoUrl: true },
    });
    if (!a || !(await this.access.canAccessFarm(user, a.farmId))) throw NOT_FOUND();
    return a;
  }

  private async manageable(user: AuthUser, id: string) {
    const a = await this.readable(user, id);
    if (!(await this.access.canManageFarm(user, a.farmId))) {
      throw new ForbiddenException({
        message: 'Seul le propriétaire peut modifier cette bête.',
        code: 'forbidden',
      });
    }
    return a;
  }

  private async defaultFarm(user: AuthUser): Promise<string | undefined> {
    const farm = await this.prisma.farm.findFirst({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return farm?.id;
  }

  /** Père et mère : de la même ferme, du bon sexe, et pas la bête elle-même. */
  private async checkParents(
    farmId: string,
    sireId?: string | null,
    damId?: string | null,
    selfId?: string,
  ) {
    for (const [pid, sex, label] of [
      [sireId, 'male', 'Le père'],
      [damId, 'female', 'La mère'],
    ] as const) {
      if (!pid) continue;
      const p = await this.prisma.animal.findUnique({
        where: { id: pid },
        select: { farmId: true, sex: true, species: true },
      });
      if (!p || p.farmId !== farmId || p.sex !== sex || pid === selfId) {
        throw new BadRequestException({
          message: `${label} doit être une bête ${sex === 'male' ? 'mâle' : 'femelle'} de la même ferme.`,
          code: 'invalid_parent',
        });
      }
    }
  }

  private fields(input: Partial<AnimalInput>): Record<string, unknown> {
    const data: Record<string, unknown> = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.species !== undefined) data.species = input.species;
    if (input.breed !== undefined) data.breed = input.breed.trim();
    if (input.sex !== undefined) data.sex = input.sex;
    if (input.birthDate !== undefined) data.birthDate = input.birthDate;
    if (input.rfid !== undefined) data.rfid = input.rfid?.trim() || null;
    if (input.valueFcfa !== undefined) data.valueFcfa = input.valueFcfa;
    if (input.weightKg !== undefined) data.weightKg = input.weightKg;
    if (input.sireId !== undefined) data.sireId = input.sireId;
    if (input.damId !== undefined) data.damId = input.damId;
    return data;
  }

  /** Traduit le doublon de puce RFID en erreur claire. */
  private async write<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({
          message: 'Ce numéro de puce RFID est déjà utilisé par une autre bête.',
          code: 'rfid_taken',
        });
      }
      throw e;
    }
  }

  private async audit(user: AuthUser, action: string, animalId: string, data?: object) {
    await this.prisma.auditLog.create({
      data: { actorId: user.id, action, entity: 'animal', entityId: animalId, data },
    });
  }
}
