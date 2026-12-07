import { Body, Controller, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { Public } from '../auth/decorators.js';
import { safeEqual } from '../auth/crypto.js';
import type { Env } from '../config/env.js';
import { IngestService } from './ingest.service.js';

const num = z.number().nullable().optional();
const ts = z.iso.datetime({ offset: true }).transform((v) => new Date(v));

const UplinkBody = z
  .object({
    radioId: z.string().trim().min(1).max(64).optional(),
    serial: z.string().trim().min(1).max(32).optional(),
    firmware: z.string().trim().min(1).max(20).optional(),
    samples: z
      .array(
        z.object({
          ts,
          lat: num,
          lng: num,
          tempC: num,
          ruminationMin: num,
          activity: num,
          batteryPct: num,
          rssi: num,
        }),
      )
      .max(500)
      .default([]),
    events: z
      .array(
        z.object({
          type: z.enum(['strap_cut', 'strap_restored', 'clasp_forced', 'clasp_locked']),
          ts,
          lat: num,
          lng: num,
        }),
      )
      .max(50)
      .optional(),
    acks: z.array(z.uuid()).max(50).optional(),
  })
  .refine((b) => b.radioId || b.serial, 'radioId ou serial obligatoire');

@ApiTags('Colliers')
@Controller('ingest')
export class IngestController {
  private readonly key: string;

  constructor(
    private readonly ingest: IngestService,
    config: ConfigService<Env, true>,
  ) {
    this.key = config.get('INGEST_KEY', { infer: true });
  }

  @Post('uplinks')
  @Public()
  @HttpCode(200)
  @ApiHeader({ name: 'X-Ingest-Key', required: true })
  @ApiOperation({
    summary: 'Message d’un collier : mesures, événements sangle / fermoir, acquittements',
    description:
      'Format commun à tous les réseaux. Réponse : mesures acceptées / rejetées et commandes à exécuter.',
  })
  uplink(
    @Headers('x-ingest-key') key: string | undefined,
    @Body() raw: unknown,
  ) {
    // La clé est vérifiée avant de lire le contenu : un inconnu n'apprend rien du format attendu.
    if (!key || !safeEqual(key, this.key)) {
      throw new UnauthorizedException({ message: 'Clé de réception invalide.', code: 'unauthorized' });
    }
    return this.ingest.ingest(new ZodPipe(UplinkBody).transform(raw));
  }
}
