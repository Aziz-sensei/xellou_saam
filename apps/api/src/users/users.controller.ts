import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isStaffRole, STAFF_ROLES } from '@xellou/shared';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionsService } from '../auth/sessions.service.js';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

const ListQuery = z.object({ scope: z.enum(['all', 'staff']).default('all') });
const UpdateBody = z
  .object({
    role: z.enum(STAFF_ROLES).optional(),
    status: z.enum(['active', 'suspended']).optional(),
  })
  .strict()
  .refine((b) => b.role || b.status, 'Rien à changer');

const SELECT = {
  id: true,
  fullName: true,
  role: true,
  phone: true,
  email: true,
  language: true,
  status: true,
  createdAt: true,
  totpEnabledAt: true,
} satisfies Prisma.UserSelect;

@ApiTags('Comptes')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  @Get()
  @Roles('super_admin', 'support')
  @ApiOperation({ summary: 'Liste des comptes (équipe : super admin, support) ; scope=staff pour l’équipe seule' })
  async list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    const users = await this.prisma.user.findMany({
      where: q.scope === 'staff' ? { role: { in: [...STAFF_ROLES] } } : {},
      select: {
        ...SELECT,
        sessions: { orderBy: { lastUsedAt: 'desc' }, take: 1, select: { lastUsedAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return users.map(({ sessions, totpEnabledAt, ...u }) => ({
      ...u,
      mfaEnabled: !!totpEnabledAt,
      lastActiveAt: sessions[0]?.lastUsedAt ?? null,
    }));
  }

  @Patch(':id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Super admin : changer le rôle d’un membre de l’équipe ou suspendre / réactiver un compte' })
  async update(
    @CurrentUser() actor: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateBody)) body: z.infer<typeof UpdateBody>,
  ) {
    if (id === actor.id) {
      throw new ForbiddenException({
        message: 'Vous ne pouvez pas changer votre propre rôle ni suspendre votre propre compte.',
        code: 'self_update_forbidden',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true, status: true } });
    if (!user) throw new NotFoundException({ message: 'Compte introuvable.', code: 'user_not_found' });
    // Un éleveur ne devient pas membre de l'équipe (ni l'inverse) : ce sont deux espaces distincts.
    if (body.role && !isStaffRole(user.role)) {
      throw new BadRequestException({
        message: 'Le rôle d’un éleveur ne se change pas ici.',
        code: 'role_not_staff',
      });
    }
    const data: Prisma.UserUpdateInput = {};
    const changes: Record<string, { from: string; to: string }> = {};
    if (body.role && body.role !== user.role) {
      data.role = body.role;
      changes.role = { from: user.role, to: body.role };
    }
    if (body.status && body.status !== user.status) {
      data.status = body.status;
      changes.status = { from: user.status, to: body.status };
    }
    if (Object.keys(changes).length) {
      await this.prisma.$transaction([
        this.prisma.user.update({ where: { id }, data }),
        this.prisma.auditLog.create({
          data: {
            actorId: actor.id,
            action: changes.status?.to === 'suspended' ? 'user.suspended' : changes.status ? 'user.reactivated' : 'user.role_changed',
            entity: 'user',
            entityId: id,
            data: changes,
          },
        }),
      ]);
      // Nouveau rôle ou compte suspendu : on déconnecte partout pour que les droits changent aussitôt.
      await this.sessions.revokeUser(id);
    }
    const out = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: SELECT });
    const { totpEnabledAt, ...rest } = out;
    return { ...rest, mfaEnabled: !!totpEnabledAt };
  }
}
