import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AccessService } from '../access/access.service.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FarmBody } from '../breeders/breeders.controller.js';

const UpdateFarm = FarmBody.partial();
const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

const FARM_SELECT = {
  id: true,
  name: true,
  region: true,
  commune: true,
  ownerId: true,
  owner: { select: { fullName: true } },
  subscription: { select: { paidUntil: true, state: true } },
  _count: {
    select: { animals: { where: { lifeStatus: { in: ['active' as const, 'stolen' as const] } } } },
  },
};

@ApiTags('Exploitations')
@ApiBearerAuth()
@Controller('farms')
export class FarmsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Exploitations visibles par le compte connecté (périmètre appliqué)' })
  async list(@CurrentUser() user: AuthUser) {
    const ids = await this.access.farmIdsFor(user);
    const farms = await this.prisma.farm.findMany({
      where: ids === null ? {} : { id: { in: ids } },
      select: FARM_SELECT,
      orderBy: { name: 'asc' },
    });
    return farms.map((f) => this.out(f, user));
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une exploitation (propriétaire ou équipe)' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateFarm)) body: z.infer<typeof UpdateFarm>,
  ) {
    if (!(await this.access.canAccessFarm(user, id))) {
      throw new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
    }
    if (!(await this.access.canManageFarm(user, id))) {
      throw new ForbiddenException({
        message: 'Seul le propriétaire peut modifier la ferme.',
        code: 'forbidden',
      });
    }
    const farm = await this.prisma.farm.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.region !== undefined ? { region: body.region } : {}),
        ...(body.commune !== undefined ? { commune: body.commune || null } : {}),
      },
      select: FARM_SELECT,
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'farm.updated',
        entity: 'farm',
        entityId: id,
        data: { fields: Object.keys(body) },
      },
    });
    return this.out(farm, user);
  }

  private out(
    f: {
      id: string;
      name: string;
      region: string;
      commune: string | null;
      ownerId: string;
      owner: { fullName: string };
      subscription: { paidUntil: Date; state: string } | null;
      _count: { animals: number };
    },
    user: AuthUser,
  ) {
    return {
      id: f.id,
      name: f.name,
      region: f.region,
      commune: f.commune,
      ownerName: f.owner.fullName,
      isOwner: f.ownerId === user.id,
      animalCount: f._count.animals,
      paidUntil: f.subscription?.paidUntil ?? null,
      subscriptionState: f.subscription?.state ?? null,
    };
  }
}
