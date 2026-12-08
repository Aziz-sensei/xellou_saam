import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  FLEET_RULES,
  GEOFENCE_RULES,
  isStaffRole,
  ringCenter,
  transformRing,
  ZONE_KINDS,
} from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { AnimalsService } from '../animals/animals.service.js';
import { FleetService } from '../fleet/fleet.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GeoService, type ZoneOut } from './geo.service.js';

/** « Agent Xellou Sam » qui dessine les zones à l'installation (maquette retenue, écran Carte). */
const ZONE_EDITORS = ['super_admin', 'support', 'iot_technician'];
const canEditZones = (u: AuthUser) => ZONE_EDITORS.includes(u.role);

const latLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
const radius = z.number().min(GEOFENCE_RULES.minRadiusM).max(GEOFENCE_RULES.maxRadiusM);
const ring = z.array(latLng).min(3, 'Au moins 3 points').max(GEOFENCE_RULES.maxVertices);

const ShapeBody = z.discriminatedUnion('shape', [
  z.object({ shape: z.literal('circle'), center: latLng, radiusM: radius }),
  z.object({ shape: z.literal('polygon'), ring }),
]);
const CreateZone = z.intersection(
  z.object({ name: z.string().trim().min(1, 'Nom obligatoire').max(60), kind: z.enum(ZONE_KINDS) }),
  ShapeBody,
);
const UpdateZone = z.intersection(
  z.object({
    name: z.string().trim().min(1).max(60).optional(),
    kind: z.enum(ZONE_KINDS).optional(),
    active: z.boolean().optional(),
  }),
  ShapeBody.or(z.object({ shape: z.undefined() })),
);
/** Éleveur : seulement agrandir et déplacer (jamais réduire sous la taille de départ). */
const AdjustZone = z
  .object({ center: latLng.optional(), scale: z.number().min(1).max(5).default(1) })
  .refine((b) => b.center || b.scale > 1, 'Rien à changer');
const Track = z.object({ hours: z.coerce.number().int().min(1).max(7 * 24).default(GEOFENCE_RULES.trackHours) });
const FarmCommand = z.object({ type: z.enum(['led_on', 'led_off']) });

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });
const FARM_NOT_FOUND = () =>
  new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
const ZONE_NOT_FOUND = () => new NotFoundException({ message: 'Zone introuvable.', code: 'zone_not_found' });
const FORBIDDEN = () =>
  new ForbiddenException({ message: 'Accès non autorisé pour ce compte.', code: 'forbidden' });

@ApiTags('Carte & pâturages')
@ApiBearerAuth()
@Controller()
export class MapController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly animals: AnimalsService,
    private readonly geo: GeoService,
    private readonly fleet: FleetService,
  ) {}

  @Get('farms/:id/map')
  @ApiOperation({ summary: 'Carte d’une exploitation : pâturages, bêtes, dernière position et lieu en mots' })
  async map(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    const farm = await this.readableFarm(user, id);
    const [zones, list, center] = await Promise.all([
      this.geo.zones([id]),
      this.animals.list(user, { farmId: id, limit: 200, offset: 0 }),
      this.geo.farmCenter(id),
    ]);
    const positions = await this.geo.lastPositions(list.items.map((a) => a.id));
    const animals = list.items.map((a) => {
      const pos = positions.get(a.id) ?? null;
      return { ...a, position: pos, place: this.geo.place(pos, zones) };
    });
    const pasture = zones.find((z) => z.kind === 'allowed' && z.active);
    return {
      farm: {
        id: farm.id,
        name: farm.name,
        center: center ?? pasture?.center ?? animals.find((a) => a.position)?.position ?? null,
      },
      zones,
      animals,
      canEditZones: canEditZones(user),
      canAdjustZones: canEditZones(user) || farm.ownerId === user.id,
    };
  }

  @Get('animals/:id/track')
  @ApiOperation({ summary: 'Trajet d’une bête (24 h par défaut), une position toutes les 10 min' })
  async track(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Query(new ZodPipe(Track)) q: z.infer<typeof Track>,
  ) {
    const a = await this.prisma.animal.findUnique({ where: { id }, select: { farmId: true } });
    if (!a || !(await this.access.canAccessFarm(user, a.farmId))) {
      throw new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });
    }
    const sold = isStaffRole(user.role)
      ? null
      : await this.prisma.ownershipTransfer.findFirst({
          where: { animalId: id, status: 'completed', toFarmId: a.farmId },
          orderBy: { completedAt: 'desc' },
          select: { completedAt: true },
        });
    return { hours: q.hours, points: await this.geo.track(id, q.hours, sold?.completedAt ?? null) };
  }

  @Post('farms/:id/zones')
  @ApiOperation({ summary: 'Équipe : dessiner un pâturage ou une zone interdite (cercle ou polygone)' })
  async createZone(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) farmId: string,
    @Body(new ZodPipe(CreateZone)) body: z.infer<typeof CreateZone>,
  ) {
    await this.readableFarm(user, farmId);
    if (!canEditZones(user)) throw FORBIDDEN();
    const zoneId = await this.geo.createZone(farmId, body);
    await this.changed(user, farmId, 'zone.created', zoneId);
    return this.geo.zone(zoneId);
  }

  @Patch('zones/:id')
  @ApiOperation({ summary: 'Équipe : modifier, redessiner, activer ou désactiver une zone' })
  async updateZone(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateZone)) body: z.infer<typeof UpdateZone>,
  ) {
    const zone = await this.readableZone(user, id);
    if (!canEditZones(user)) throw FORBIDDEN();
    await this.geo.updateZone(id, body);
    await this.changed(user, zone.farmId, 'zone.updated', id, { fields: Object.keys(body) });
    return this.geo.zone(id);
  }

  @Post('zones/:id/adjust')
  @HttpCode(200)
  @ApiOperation({ summary: 'Éleveur : agrandir ou déplacer son pâturage' })
  async adjustZone(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(AdjustZone)) body: z.infer<typeof AdjustZone>,
  ) {
    const zone = await this.readableZone(user, id);
    const owner = !isStaffRole(user.role) && (await this.access.canManageFarm(user, zone.farmId));
    if (!owner && !canEditZones(user)) throw FORBIDDEN();
    // Les zones interdites ne se changent qu'avec l'équipe.
    if (zone.kind !== 'allowed' && !canEditZones(user)) throw FORBIDDEN();
    if (zone.shape === 'circle') {
      await this.geo.updateZone(id, {
        shape: 'circle',
        center: body.center ?? zone.center!,
        radiusM: Math.min(GEOFENCE_RULES.maxRadiusM, zone.radiusM! * body.scale),
      });
    } else {
      const r = transformRing(zone.ring!, body.scale, body.center ?? ringCenter(zone.ring!));
      await this.geo.updateZone(id, { shape: 'polygon', ring: r });
    }
    await this.changed(user, zone.farmId, 'zone.adjusted', id, { scale: body.scale, moved: !!body.center });
    return this.geo.zone(id);
  }

  @Delete('zones/:id')
  @ApiOperation({ summary: 'Équipe : supprimer une zone' })
  async deleteZone(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    const zone = await this.readableZone(user, id);
    if (!canEditZones(user)) throw FORBIDDEN();
    await this.prisma.zone.delete({ where: { id } });
    await this.changed(user, zone.farmId, 'zone.deleted', id, { name: zone.name });
    return { ok: true };
  }

  @Put('farms/:id/location')
  @ApiOperation({ summary: 'Position de la ferme sur la carte' })
  async setLocation(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(latLng)) body: z.infer<typeof latLng>,
  ) {
    await this.readableFarm(user, id);
    if (!(await this.access.canManageFarm(user, id)) && !canEditZones(user)) throw FORBIDDEN();
    await this.geo.setFarmCenter(id, body);
    await this.prisma.auditLog.create({
      data: { actorId: user.id, action: 'farm.located', entity: 'farm', entityId: id },
    });
    return { center: body };
  }

  @Post('farms/:id/collars/commands')
  @ApiOperation({ summary: 'Allumer (ou éteindre) la lumière de tous les colliers de la ferme' })
  async farmCommand(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(FarmCommand)) body: z.infer<typeof FarmCommand>,
  ) {
    await this.readableFarm(user, id);
    if (isStaffRole(user.role) && !ZONE_EDITORS.includes(user.role)) throw FORBIDDEN();
    const devices = await this.fleet.farmDeviceIds(id);
    const queued = await this.fleet.queue(
      devices,
      body.type,
      user.id,
      body.type === 'led_on' ? { durationMin: FLEET_RULES.ledDurationMin } : {},
    );
    await this.prisma.auditLog.create({
      data: { actorId: user.id, action: `farm.command.${body.type}`, entity: 'farm', entityId: id, data: { queued } },
    });
    return { collars: devices.length, queued };
  }

  // ───────────── outils ─────────────

  private async readableFarm(user: AuthUser, id: string) {
    const farm = await this.prisma.farm.findUnique({
      where: { id },
      select: { id: true, name: true, ownerId: true },
    });
    if (!farm || !(await this.access.canAccessFarm(user, id))) throw FARM_NOT_FOUND();
    return farm;
  }

  private async readableZone(user: AuthUser, id: string): Promise<ZoneOut> {
    const zone = await this.geo.zone(id);
    if (!zone || !(await this.access.canAccessFarm(user, zone.farmId))) throw ZONE_NOT_FOUND();
    return zone;
  }

  /** Journal d'audit + envoi des nouvelles zones aux colliers (évaluation embarquée, docs/02 §6.7). */
  private async changed(user: AuthUser, farmId: string, action: string, zoneId: string, data: object = {}) {
    await this.prisma.auditLog.create({
      data: { actorId: user.id, action, entity: 'zone', entityId: zoneId, data: { farmId, ...data } },
    });
    await this.fleet.queue(await this.fleet.farmDeviceIds(farmId), 'sync_zones', user.id);
  }
}

