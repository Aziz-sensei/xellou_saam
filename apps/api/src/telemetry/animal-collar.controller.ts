import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isReduced, isStaffRole, TELEMETRY_RANGES, type TelemetryRange } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { FleetService } from '../fleet/fleet.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryService } from './telemetry.service.js';

const Range = z.object({
  range: z.enum(Object.keys(TELEMETRY_RANGES) as [TelemetryRange, ...TelemetryRange[]]).default('24h'),
});
/** Depuis la fiche de la bête : lumière pour la retrouver, appel par le haut‑parleur. */
const Command = z.object({ type: z.enum(['led_on', 'voice']) });
const STAFF_COMMANDERS = ['super_admin', 'iot_technician', 'support'];

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });
const NOT_FOUND = () =>
  new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });

@ApiTags('Cheptel')
@ApiBearerAuth()
@Controller('animals')
export class AnimalCollarController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly telemetry: TelemetryService,
    private readonly fleet: FleetService,
  ) {}

  @Get(':id/telemetry')
  @ApiOperation({ summary: 'Courbes de la bête : température, rumination, activité (24 h, 7 j, 30 j)' })
  async series(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Query(new ZodPipe(Range)) q: z.infer<typeof Range>,
  ) {
    const a = await this.readable(user, id);
    if (!isStaffRole(user.role)) {
      const sub = await this.prisma.subscription.findUnique({ where: { farmId: a.farmId }, select: { state: true } });
      if (isReduced(sub?.state ?? null)) {
        throw new ForbiddenException({
          message: 'Courbes en pause : rechargez l’abonnement pour les revoir.',
          code: 'plan_reduced',
        });
      }
    }
    return this.telemetry.series(a, q.range);
  }

  @Get(':id/collar/commands')
  @ApiOperation({ summary: 'Dernières commandes envoyées au collier de la bête' })
  async commands(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    const a = await this.readable(user, id);
    return a.deviceId ? this.fleet.commands(a.deviceId) : [];
  }

  @Post(':id/collar/commands')
  @ApiOperation({ summary: 'Faire clignoter ou sonner le collier de la bête' })
  async command(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(Command)) body: z.infer<typeof Command>,
  ) {
    if (isStaffRole(user.role) && !STAFF_COMMANDERS.includes(user.role)) {
      throw new ForbiddenException({ message: 'Accès non autorisé pour ce compte.', code: 'forbidden' });
    }
    const a = await this.readable(user, id);
    if (!a.deviceId) {
      throw new NotFoundException({ message: 'Cette bête n’a pas de collier.', code: 'no_collar' });
    }
    return this.fleet.command(user, a.deviceId, body.type);
  }

  /** Toute personne qui voit la bête (propriétaire, membre, équipe) peut lire ses courbes. */
  private async readable(user: AuthUser, id: string) {
    const a = await this.prisma.animal.findUnique({
      where: { id },
      select: {
        id: true,
        farmId: true,
        ruminationBaselineMin: true,
        assignments: { where: { endedAt: null }, take: 1, select: { deviceId: true } },
      },
    });
    if (!a || !(await this.access.canAccessFarm(user, a.farmId))) throw NOT_FOUND();
    return {
      id: a.id,
      farmId: a.farmId,
      ruminationBaselineMin: a.ruminationBaselineMin,
      deviceId: a.assignments[0]?.deviceId ?? null,
    };
  }
}
