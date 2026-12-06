import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('Comptes')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Roles('super_admin', 'support')
  @ApiOperation({ summary: 'Liste des comptes (équipe : super admin, support)' })
  list() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        role: true,
        phone: true,
        email: true,
        language: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}
