import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccessService } from '../access/access.service.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';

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
      select: {
        id: true,
        name: true,
        region: true,
        commune: true,
        _count: { select: { animals: true } },
      },
      orderBy: { name: 'asc' },
    });
    return farms.map(({ _count, ...f }) => ({ ...f, animalCount: _count.animals }));
  }
}
