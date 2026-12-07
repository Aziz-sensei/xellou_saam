import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isValidTime, normalizeSenegalPhone, VET_RULES } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { VetsService } from './vets.service.js';

const ALL_STAFF = ['super_admin', 'support', 'finance', 'iot_technician'] as const;
/** Gérer l'annuaire : super admin et support (relation avec les partenaires). */
const VET_EDITORS = ['super_admin', 'support'] as const;

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

const phone = z
  .string()
  .max(30)
  .transform((v, ctx) => {
    const p = normalizeSenegalPhone(v);
    if (!p) ctx.addIssue({ code: 'custom', message: 'Numéro sénégalais invalide' });
    return p ?? '';
  });
const time = z.string().refine(isValidTime, 'Heure attendue : 08:00');
const slot = z
  .object({ weekday: z.number().int().min(0).max(6), opens: time, closes: time })
  .refine((s) => s.opens < s.closes, { message: 'La fermeture doit suivre l’ouverture', path: ['closes'] });

const VetBody = z.object({
  fullName: z.string().trim().min(3, 'Nom obligatoire').max(80),
  clinic: z.string().trim().min(2, 'Cabinet obligatoire').max(100),
  specialty: z.string().trim().max(80).nullable().optional().transform((v) => v || null),
  phone,
  whatsapp: phone.nullable().optional().or(z.literal('').transform(() => null)),
  location: z.object({ lat: z.number().min(12).max(17), lng: z.number().min(-18).max(-11) }, {
    error: 'Placez le cabinet sur la carte',
  }),
  coverageKm: z.number().int().min(1).max(VET_RULES.maxCoverageKm),
  languages: z.array(z.enum(['wo', 'ff', 'srr', 'fr'])).min(1, 'Au moins une langue').max(4),
  rating: z.number().min(0).max(5).nullable().optional(),
  responseMin: z.number().int().min(1).max(24 * 60).nullable().optional(),
  nightDuty: z.boolean(),
  isPartner: z.boolean().default(true),
  feeFcfa: z.number().int().min(0).max(1_000_000).nullable().optional(),
  schedules: z.array(slot).max(21),
});
const VetPatch = VetBody.partial();

const ListQuery = z.object({
  q: z.string().trim().max(60).optional().transform((v) => v || undefined),
  partner: z.enum(['yes', 'no']).optional(),
});
const NearbyQuery = z.object({ farmId: z.uuid() });
const ContactBody = z.object({
  channel: z.enum(['call', 'whatsapp', 'directions']),
  animalId: z.uuid().optional(),
  farmId: z.uuid().optional(),
  share: z.boolean().default(true),
});

@ApiTags('Vétérinaires')
@ApiBearerAuth()
@Controller('vets')
export class VetsController {
  constructor(
    private readonly vets: VetsService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Équipe : annuaire des vétérinaires, disponibilité du moment' })
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.vets.list(q);
  }

  @Get('nearby')
  @ApiOperation({
    summary: 'Vétérinaires partenaires pour une ferme : disponibles et couvrant la ferme d’abord, puis distance, délai et note (RG‑19)',
  })
  async nearby(@CurrentUser() user: AuthUser, @Query(new ZodPipe(NearbyQuery)) q: z.infer<typeof NearbyQuery>) {
    if (!(await this.access.canAccessFarm(user, q.farmId))) {
      throw new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
    }
    return this.vets.nearby(q.farmId);
  }

  @Get(':id')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Équipe : fiche d’un vétérinaire' })
  get(@Param('id', uuid) id: string) {
    return this.vets.get(id);
  }

  @Post()
  @Roles(...VET_EDITORS)
  @ApiOperation({ summary: 'Ajouter un vétérinaire' })
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(VetBody)) body: z.infer<typeof VetBody>) {
    return this.vets.create(user, body);
  }

  @Patch(':id')
  @Roles(...VET_EDITORS)
  @ApiOperation({ summary: 'Modifier un vétérinaire, ses horaires, activer ou désactiver le partenariat' })
  update(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body(new ZodPipe(VetPatch)) body: z.infer<typeof VetPatch>) {
    return this.vets.update(user, id, body);
  }

  @Post(':id/contact')
  @HttpCode(200)
  @ApiOperation({ summary: 'L’éleveur appelle / écrit / cherche la route ; envoie la fiche de la bête au vétérinaire' })
  contact(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Body(new ZodPipe(ContactBody)) body: z.infer<typeof ContactBody>) {
    return this.vets.contact(user, id, body);
  }
}
