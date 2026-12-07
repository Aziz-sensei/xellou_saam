import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { toCsv } from '@xellou/shared';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

const AUDIT_READERS = ['super_admin', 'support'] as const;
const CSV_MAX = 10_000;

const opt = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => v || undefined);
const AuditQuery = z.object({
  entity: opt(40),
  action: opt(60),
  actorId: z.uuid().optional(),
  entityId: opt(60),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
type AuditQuery = z.infer<typeof AuditQuery>;

const SELECT = {
  id: true,
  action: true,
  entity: true,
  entityId: true,
  data: true,
  at: true,
  actor: { select: { id: true, fullName: true, role: true } },
} satisfies Prisma.AuditLogSelect;

function where(q: AuditQuery): Prisma.AuditLogWhereInput {
  return {
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.action ? { action: q.action } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.entityId ? { entityId: q.entityId } : {}),
    ...(q.from || q.to ? { at: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) } } : {}),
  };
}

/** Journal d'audit (lecture seule) : qui a fait quoi, quand, sur quoi. Jamais modifiable depuis l'application. */
@ApiTags('Journal d’audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles(...AUDIT_READERS)
  @ApiOperation({ summary: 'Journal d’audit filtré (objet, action, auteur, dates), du plus récent au plus ancien' })
  async list(@Query(new ZodPipe(AuditQuery)) q: AuditQuery) {
    const w = where(q);
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: w,
        select: SELECT,
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
      this.prisma.auditLog.count({ where: w }),
    ]);
    return { items, total, page: q.page, limit: q.limit };
  }

  @Get('facets')
  @Roles(...AUDIT_READERS)
  @ApiOperation({ summary: 'Valeurs possibles des filtres : objets, actions et auteurs présents dans le journal' })
  async facets() {
    const [entities, actions, actors] = await Promise.all([
      this.prisma.auditLog.groupBy({ by: ['entity'], _count: { _all: true }, orderBy: { entity: 'asc' } }),
      this.prisma.auditLog.groupBy({ by: ['action'], _count: { _all: true }, orderBy: { action: 'asc' } }),
      this.prisma.user.findMany({
        where: { auditLogs: { some: {} } },
        select: { id: true, fullName: true, role: true },
        orderBy: { fullName: 'asc' },
      }),
    ]);
    return {
      entities: entities.map((e) => e.entity),
      actions: actions.map((a) => a.action),
      actors,
    };
  }

  @Get('export.csv')
  @Roles(...AUDIT_READERS)
  @ApiOperation({ summary: `Export CSV du journal filtré (au plus ${CSV_MAX} lignes)` })
  async csv(@Query(new ZodPipe(AuditQuery)) q: AuditQuery, @Res({ passthrough: true }) res: Response) {
    const rows = await this.prisma.auditLog.findMany({
      where: where(q),
      select: SELECT,
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: CSV_MAX,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="xellou-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    return toCsv(
      ['Date', 'Auteur', 'Rôle', 'Action', 'Objet', 'Identifiant', 'Détails'],
      rows.map((r) => [
        r.at, r.actor?.fullName ?? 'Système', r.actor?.role ?? null, r.action, r.entity, r.entityId,
        r.data === null ? null : JSON.stringify(r.data),
      ]),
    );
  }
}
