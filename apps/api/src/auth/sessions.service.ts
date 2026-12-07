import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AUTH_RULES, isStaffRole } from '@xellou/shared';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { randomToken, sha256 } from './crypto.js';

export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

export interface IssuedSession {
  sessionId: string;
  refreshToken: string;
  expiresAt: Date;
}

export type RotateResult =
  | { ok: true; userId: string; role: Role; session: IssuedSession }
  | { ok: false; reason: 'unknown' | 'expired' | 'reused' | 'inactive' };

/**
 * Sessions à jeton de renouvellement rotatif : chaque renouvellement remplace le jeton.
 * Réutiliser un ancien jeton (signe de vol) révoque toute la famille de sessions.
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger('Sessions');
  constructor(private readonly prisma: PrismaService) {}

  static lifetimeMs(role: Role): number {
    return isStaffRole(role)
      ? AUTH_RULES.staffSessionHours * 3_600_000
      : AUTH_RULES.breederSessionDays * 86_400_000;
  }

  async create(
    userId: string,
    role: Role,
    meta: SessionMeta,
    familyId: string = randomUUID(),
  ): Promise<IssuedSession> {
    const refreshToken = randomToken(32);
    const expiresAt = new Date(Date.now() + SessionsService.lifetimeMs(role));
    const s = await this.prisma.session.create({
      data: {
        userId,
        familyId,
        tokenHash: sha256(refreshToken),
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 300),
        ip: meta.ip,
      },
    });
    return { sessionId: s.id, refreshToken, expiresAt };
  }

  async rotate(refreshToken: string, meta: SessionMeta): Promise<RotateResult> {
    const current = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(refreshToken) },
      include: { user: { select: { role: true, status: true } } },
    });
    if (!current) return { ok: false, reason: 'unknown' };
    if (current.revokedAt) {
      await this.revokeFamily(current.familyId);
      this.logger.warn(`Réutilisation d'un jeton révoqué : famille ${current.familyId} révoquée`);
      await this.prisma.auditLog.create({
        data: {
          actorId: current.userId,
          action: 'auth.refresh_token_reused',
          entity: 'session',
          entityId: current.familyId,
        },
      });
      return { ok: false, reason: 'reused' };
    }
    if (current.expiresAt <= new Date()) return { ok: false, reason: 'expired' };
    if (current.user.status !== 'active') return { ok: false, reason: 'inactive' };

    const next = await this.create(current.userId, current.user.role, meta, current.familyId);
    // Révocation conditionnelle : si deux renouvellements arrivent en même temps, un seul gagne.
    const { count } = await this.prisma.session.updateMany({
      where: { id: current.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedBy: next.sessionId, lastUsedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(current.familyId);
      return { ok: false, reason: 'reused' };
    }
    return { ok: true, userId: current.userId, role: current.user.role, session: next };
  }

  async revokeByToken(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Déconnecte un compte partout (compte suspendu ou rôle changé). */
  async revokeUser(userId: string): Promise<number> {
    const r = await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return r.count;
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Une session est valide si elle n'est ni révoquée ni expirée, et que le compte est actif. */
  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const s = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        userId: true,
        revokedAt: true,
        expiresAt: true,
        user: { select: { status: true } },
      },
    });
    return (
      !!s &&
      s.userId === userId &&
      !s.revokedAt &&
      s.expiresAt > new Date() &&
      s.user.status === 'active'
    );
  }
}
