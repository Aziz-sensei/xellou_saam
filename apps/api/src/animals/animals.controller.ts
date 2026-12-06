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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HEALTH_RECORD_TYPES, HERD_RULES, LIFE_STATUSES, SEXES, SPECIES } from '@xellou/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { AnimalsService } from './animals.service.js';

const isoDate = z.iso
  .date('Date attendue au format AAAA-MM-JJ')
  .transform((d) => new Date(`${d}T00:00:00Z`));

const AnimalFields = z.object({
  name: z.string().trim().min(1, 'Nom obligatoire').max(60),
  species: z.enum(SPECIES),
  breed: z.string().trim().min(1, 'Race obligatoire').max(60),
  sex: z.enum(SEXES),
  birthDate: isoDate
    .refine((d) => d.getTime() <= Date.now(), 'La date de naissance est dans le futur')
    .nullable()
    .optional(),
  rfid: z
    .string()
    .trim()
    .regex(/^\d{15}$/, 'La puce RFID a 15 chiffres')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  valueFcfa: z.number().int().min(0).max(100_000_000).nullable().optional(),
  weightKg: z.number().min(0).max(2000).nullable().optional(),
  sireId: z.uuid().nullable().optional(),
  damId: z.uuid().nullable().optional(),
});

const CreateAnimal = AnimalFields.extend({ farmId: z.uuid().optional() });
const UpdateAnimal = AnimalFields.partial();

const ListAnimals = z.object({
  farmId: z.uuid().optional(),
  q: z.string().max(60).optional(),
  species: z.enum(SPECIES).optional(),
  lifeStatus: z.enum([...LIFE_STATUSES, 'all']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

const HealthRecordBody = z
  .object({
    type: z.enum(HEALTH_RECORD_TYPES),
    label: z.string().trim().min(1, 'Libellé obligatoire').max(80),
    doneAt: isoDate.nullable().optional(),
    dueAt: isoDate.nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .refine((r) => !r.doneAt || r.doneAt.getTime() <= Date.now(), {
    path: ['doneAt'],
    message: 'Un soin fait ne peut pas être dans le futur',
  });

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });

@ApiTags('Cheptel')
@ApiBearerAuth()
@Controller('animals')
export class AnimalsController {
  constructor(private readonly animals: AnimalsService) {}

  @Get()
  @ApiOperation({ summary: 'Bêtes visibles (périmètre appliqué), avec leur état et leur collier' })
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodPipe(ListAnimals)) q: z.infer<typeof ListAnimals>,
  ) {
    return this.animals.list(user, q);
  }

  @Post()
  @ApiOperation({ summary: 'Ajouter une bête (propriétaire de la ferme ou équipe)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(CreateAnimal)) body: z.infer<typeof CreateAnimal>,
  ) {
    const { farmId, ...input } = body;
    return this.animals.create(user, farmId, input);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Passeport d’une bête : identité, filiation, carnet, alertes' })
  get(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.animals.get(user, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier une bête (propriétaire de la ferme ou équipe)' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(UpdateAnimal)) body: z.infer<typeof UpdateAnimal>,
  ) {
    return this.animals.update(user, id, body);
  }

  @Post(':id/photo')
  @HttpCode(200)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Photo de la bête (JPEG, PNG ou WebP, 5 Mo maximum)' })
  @UseInterceptors(
    FileInterceptor('photo', { limits: { fileSize: HERD_RULES.photoMaxBytes, files: 1 } }),
  )
  setPhoto(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @UploadedFile() file: { buffer: Buffer; size: number } | undefined,
  ) {
    return this.animals.setPhoto(user, id, file);
  }

  @Get(':id/photo')
  @ApiOperation({ summary: 'Photo de la bête (accès contrôlé)' })
  async photo(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string, @Res() res: Response) {
    const file = await this.animals.photo(user, id);
    res.set({
      'Content-Type': file.type,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(file.data);
  }

  @Post(':id/stolen')
  @HttpCode(200)
  @ApiOperation({ summary: 'RG-12 : déclarer la bête volée' })
  declareStolen(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.animals.declareStolen(user, id);
  }

  @Post(':id/recovered')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bête retrouvée : retour au statut actif' })
  recovered(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.animals.markRecovered(user, id);
  }

  @Post(':id/health-records')
  @ApiOperation({ summary: 'Ajouter une ligne au carnet sanitaire' })
  addHealthRecord(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(HealthRecordBody)) body: z.infer<typeof HealthRecordBody>,
  ) {
    return this.animals.addHealthRecord(user, id, body);
  }
}
