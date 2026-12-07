import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DEVICE_STATES, WEB_COMMANDS } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { FleetService } from './fleet.service.js';

const ALL_STAFF = ['super_admin', 'support', 'finance', 'iot_technician'] as const;
/** Gérer le parc (stock, pose, SIM) : super admin et technicien IoT. */
const FLEET_MANAGERS = ['super_admin', 'iot_technician'] as const;
/** Faire clignoter / sonner un collier : aussi le support (aide à l'éleveur). */
const COMMANDERS = ['super_admin', 'iot_technician', 'support'] as const;

const optionalId = (max: number, re: RegExp, msg: string) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(re, msg)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null));

const radioId = optionalId(32, /^[0-9A-Fa-f]{8,32}$|^\d{15}$/, 'DevEUI (hexadécimal) ou IMEI (15 chiffres)');
const simIccid = optionalId(22, /^\d{18,22}$/, 'ICCID : 18 à 22 chiffres');
const firmware = z.string().trim().regex(/^\d+\.\d+\.\d+$/, 'Version attendue : 1.4.2');

const CreateDevice = z.object({
  serial: z
    .string()
    .trim()
    .regex(/^XS-\d{4}$/i, 'Numéro attendu : XS-0123'),
  radioId,
  firmware,
  simIccid,
});

const UpdateDevice = z.object({
  radioId,
  firmware: firmware.optional(),
  simIccid,
  state: z.enum(['stock', 'maintenance', 'retired']).optional(),
});

const ListDevices = z.object({
  q: z.string().max(40).optional(),
  state: z.enum(DEVICE_STATES).optional(),
  issue: z
    .enum(['strap_cut', 'clasp_forced', 'offline', 'low_battery', 'sim_suspended', 'never_seen'])
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const Assign = z.object({ animalId: z.uuid() });
const Sim = z.object({ active: z.boolean() });
const Command = z.object({ type: z.enum(WEB_COMMANDS) });

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('Colliers')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly fleet: FleetService) {}

  @Get()
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Équipe : parc de colliers, filtres par état et par problème' })
  list(@Query(new ZodPipe(ListDevices)) q: z.infer<typeof ListDevices>) {
    return this.fleet.list(q);
  }

  @Post()
  @Roles(...FLEET_MANAGERS)
  @ApiOperation({ summary: 'Équipe : enregistrer un collier neuf (en stock)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(CreateDevice)) body: z.infer<typeof CreateDevice>,
  ) {
    return this.fleet.create(user, body);
  }

  @Get(':id')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Équipe : fiche d’un collier, historique de pose, commandes, derniers messages' })
  get(@Param('id', uuid) id: string) {
    return this.fleet.get(id);
  }

  @Patch(':id')
  @Roles(...FLEET_MANAGERS)
  @ApiOperation({ summary: 'Équipe : identifiants, firmware, mise en réparation ou retrait' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateDevice)) body: z.infer<typeof UpdateDevice>,
  ) {
    return this.fleet.update(user, id, body);
  }

  @Post(':id/assign')
  @HttpCode(200)
  @Roles(...FLEET_MANAGERS)
  @ApiOperation({ summary: 'Équipe : poser le collier sur une bête (association datée)' })
  assign(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(Assign)) body: z.infer<typeof Assign>,
  ) {
    return this.fleet.assign(user, id, body.animalId);
  }

  @Post(':id/unassign')
  @HttpCode(200)
  @Roles(...FLEET_MANAGERS)
  @ApiOperation({ summary: 'Équipe : retirer le collier de sa bête (retour en stock)' })
  unassign(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.fleet.unassign(user, id);
  }

  @Post(':id/sim')
  @HttpCode(200)
  @Roles(...FLEET_MANAGERS)
  @ApiOperation({ summary: 'Équipe : suspendre ou réactiver la SIM' })
  sim(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(Sim)) body: z.infer<typeof Sim>,
  ) {
    return this.fleet.setSim(user, id, body.active);
  }

  @Post(':id/commands')
  @Roles(...COMMANDERS)
  @ApiOperation({ summary: 'Équipe : faire clignoter ou sonner le collier' })
  command(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(Command)) body: z.infer<typeof Command>,
  ) {
    return this.fleet.command(user, id, body.type);
  }
}
