import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { normalizeSenegalPhone, SENEGAL_REGIONS } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { BreedersService } from './breeders.service.js';

const phone = z
  .string()
  .max(30)
  .transform((v, ctx) => {
    const p = normalizeSenegalPhone(v);
    if (!p) ctx.addIssue({ code: 'custom', message: 'Numéro de mobile sénégalais invalide' });
    return p ?? '';
  });

export const FarmBody = z.object({
  name: z.string().trim().min(2, 'Nom de la ferme obligatoire').max(80),
  region: z.enum(SENEGAL_REGIONS, 'Région du Sénégal attendue'),
  commune: z.string().trim().max(80).nullable().optional(),
});

const language = z.enum(['wo', 'ff', 'srr', 'fr']);

const CreateBreeder = z.object({
  fullName: z.string().trim().min(2, 'Nom obligatoire').max(80),
  phone,
  language: language.default('wo'),
  farm: FarmBody,
});

const UpdateBreeder = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  phone: phone.optional(),
  language: language.optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

const ListBreeders = z.object({
  q: z.string().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('Éleveurs')
@ApiBearerAuth()
@Controller('breeders')
export class BreedersController {
  constructor(private readonly breeders: BreedersService) {}

  @Get()
  @Roles('super_admin', 'support', 'finance', 'iot_technician')
  @ApiOperation({ summary: 'Équipe : liste des éleveurs, exploitations et nombre de bêtes' })
  list(@Query(new ZodPipe(ListBreeders)) q: z.infer<typeof ListBreeders>) {
    return this.breeders.list(q);
  }

  @Post()
  @Roles('super_admin', 'support')
  @ApiOperation({ summary: 'Équipe : inscrire un éleveur et sa première exploitation' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(CreateBreeder)) body: z.infer<typeof CreateBreeder>,
  ) {
    return this.breeders.create(user, body);
  }

  @Get(':id')
  @Roles('super_admin', 'support', 'finance', 'iot_technician')
  @ApiOperation({ summary: 'Équipe : fiche d’un éleveur' })
  get(@Param('id', uuid) id: string) {
    return this.breeders.get(id);
  }

  @Patch(':id')
  @Roles('super_admin', 'support')
  @ApiOperation({ summary: 'Équipe : modifier, suspendre ou réactiver un éleveur' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateBreeder)) body: z.infer<typeof UpdateBreeder>,
  ) {
    return this.breeders.update(user, id, body);
  }

  @Post(':id/farms')
  @Roles('super_admin', 'support')
  @ApiOperation({ summary: 'Équipe : ajouter une exploitation à un éleveur' })
  addFarm(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(FarmBody)) body: z.infer<typeof FarmBody>,
  ) {
    return this.breeders.addFarm(user, id, body);
  }
}
