import { Injectable } from '@nestjs/common';
import { isStaffRole } from '@xellou/shared';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Périmètre d'accès (docs/02 §5) : l'équipe Xellou Sam voit toute la plateforme,
 * un éleveur ne voit que les exploitations dont il est propriétaire ou membre.
 */
/** Rôles de l'équipe autorisés à modifier les données des éleveurs. */
export const STAFF_WRITERS = ['super_admin', 'support'] as const;
export function isStaffWriter(role: string): boolean {
  return (STAFF_WRITERS as readonly string[]).includes(role);
}

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** null = aucune restriction (équipe) ; sinon la liste des exploitations autorisées. */
  async farmIdsFor(user: AuthUser): Promise<string[] | null> {
    if (isStaffRole(user.role)) return null;
    const farms = await this.prisma.farm.findMany({
      where: { OR: [{ ownerId: user.id }, { members: { some: { userId: user.id } } }] },
      select: { id: true },
    });
    return farms.map((f) => f.id);
  }

  async canAccessFarm(user: AuthUser, farmId: string): Promise<boolean> {
    const ids = await this.farmIdsFor(user);
    return ids === null || ids.includes(farmId);
  }

  /**
   * Modifier une exploitation et ses bêtes : propriétaire de la ferme, ou équipe (super admin, support).
   * Un membre de la ferme peut consulter, compléter le carnet sanitaire et déclarer un vol, pas plus.
   */
  async canManageFarm(user: AuthUser, farmId: string): Promise<boolean> {
    if (isStaffRole(user.role)) return isStaffWriter(user.role);
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { ownerId: true },
    });
    return farm?.ownerId === user.id;
  }
}
