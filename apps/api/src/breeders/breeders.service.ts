import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { BREEDER_ROLES } from '@xellou/shared';
import { Prisma } from '../generated/prisma/client.js';
import type { AccountStatus, Language } from '../generated/prisma/enums.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface FarmInput {
  name: string;
  region: string;
  commune?: string | null;
}

export interface BreederInput {
  fullName: string;
  phone: string;
  language: Language;
  farm: FarmInput;
}

export interface BreederUpdate {
  fullName?: string;
  phone?: string;
  language?: Language;
  status?: AccountStatus;
}

const NOT_FOUND = () =>
  new NotFoundException({ message: 'Éleveur introuvable.', code: 'breeder_not_found' });

const FARM_SELECT = {
  id: true,
  name: true,
  region: true,
  commune: true,
  _count: { select: { animals: { where: { lifeStatus: { in: ['active', 'stolen'] } } } } },
  subscription: { select: { paidUntil: true, state: true } },
} satisfies Prisma.FarmSelect;

type FarmRow = Prisma.FarmGetPayload<{ select: typeof FARM_SELECT }>;

function farmOut({ _count, subscription, ...f }: FarmRow) {
  return {
    ...f,
    animalCount: _count.animals,
    paidUntil: subscription?.paidUntil ?? null,
    subscriptionState: subscription?.state ?? null,
  };
}

/** Gestion des éleveurs par l'équipe Xellou Sam (M1, M2). */
@Injectable()
export class BreedersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: { q?: string; limit: number; offset: number }) {
    const q = query.q?.trim();
    const digits = q?.replace(/\D/g, '');
    const where: Prisma.UserWhereInput = {
      role: { in: [...BREEDER_ROLES] },
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: 'insensitive' } },
              ...(digits && digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
              { farmsOwned: { some: { name: { contains: q, mode: 'insensitive' } } } },
              { farmsOwned: { some: { region: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { fullName: 'asc' },
        take: query.limit,
        skip: query.offset,
        select: {
          id: true,
          fullName: true,
          phone: true,
          role: true,
          language: true,
          status: true,
          createdAt: true,
          farmsOwned: { select: FARM_SELECT, orderBy: { name: 'asc' } },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      items: rows.map(({ farmsOwned, ...u }) => {
        const farms = farmsOwned.map(farmOut);
        return { ...u, farms, animalCount: farms.reduce((n, f) => n + f.animalCount, 0) };
      }),
      total,
    };
  }

  async get(id: string) {
    const u = await this.prisma.user.findFirst({
      where: { id, role: { in: [...BREEDER_ROLES] } },
      select: {
        id: true,
        fullName: true,
        phone: true,
        role: true,
        language: true,
        status: true,
        createdAt: true,
        farmsOwned: { select: FARM_SELECT, orderBy: { name: 'asc' } },
        farmMembers: { select: { farm: { select: { id: true, name: true } } } },
        sessions: {
          select: { lastUsedAt: true },
          orderBy: { lastUsedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!u) throw NOT_FOUND();
    const { farmsOwned, farmMembers, sessions, ...rest } = u;
    const farms = farmsOwned.map(farmOut);
    return {
      ...rest,
      farms,
      memberOf: farmMembers.map((m) => m.farm),
      animalCount: farms.reduce((n, f) => n + f.animalCount, 0),
      lastSeenAt: sessions[0]?.lastUsedAt ?? null,
    };
  }

  /** Inscription d'un éleveur et de sa première exploitation, en une seule opération. */
  async create(actor: AuthUser, input: BreederInput) {
    const user = await this.unique(() =>
      this.prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            fullName: input.fullName.trim(),
            phone: input.phone,
            language: input.language,
            role: 'breeder_owner',
          },
          select: { id: true },
        });
        await tx.farm.create({
          data: {
            name: input.farm.name.trim(),
            region: input.farm.region,
            commune: input.farm.commune?.trim() || null,
            ownerId: u.id,
          },
        });
        await tx.auditLog.create({
          data: { actorId: actor.id, action: 'breeder.created', entity: 'user', entityId: u.id },
        });
        return u;
      }),
    );
    return this.get(user.id);
  }

  async update(actor: AuthUser, id: string, input: BreederUpdate) {
    await this.get(id);
    await this.unique(() =>
      this.prisma.user.update({
        where: { id },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      }),
    );
    // Compte suspendu : toutes ses sessions sont coupées immédiatement.
    if (input.status === 'suspended') {
      await this.prisma.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: input.status ? `breeder.${input.status}` : 'breeder.updated',
        entity: 'user',
        entityId: id,
        data: { fields: Object.keys(input) },
      },
    });
    return this.get(id);
  }

  /** Ajoute une exploitation à un éleveur existant. */
  async addFarm(actor: AuthUser, ownerId: string, input: FarmInput) {
    await this.get(ownerId);
    const farm = await this.prisma.farm.create({
      data: {
        name: input.name.trim(),
        region: input.region,
        commune: input.commune?.trim() || null,
        ownerId,
      },
      select: { id: true },
    });
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, action: 'farm.created', entity: 'farm', entityId: farm.id },
    });
    return this.get(ownerId);
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({
          message: 'Ce numéro de téléphone est déjà utilisé par un autre compte.',
          code: 'phone_taken',
        });
      }
      throw e;
    }
  }
}
