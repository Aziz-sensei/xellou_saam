import { Injectable } from '@nestjs/common';
import { isStaffRole } from '@xellou/shared';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Périmètre d'accès (docs/02 §5) : l'équipe Xellou Sam voit toute la plateforme,
 * un éleveur ne voit que les exploitations dont il est propriétaire ou membre.
 */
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
}
