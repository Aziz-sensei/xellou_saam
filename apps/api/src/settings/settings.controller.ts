import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SETTINGS, SETTING_KEYS, type Settings } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import type { Env } from '../config/env.js';
import { SettingsService } from './settings.service.js';

/** Corps accepté : seulement les réglages connus, avec leur type ; les bornes sont vérifiées par le service. */
const Patch_ = z
  .object(
    Object.fromEntries(
      SETTING_KEYS.map((k) => [
        k,
        (SETTINGS[k].kind === 'days' ? z.array(z.number().int()).max(20) : z.number()).optional(),
      ]),
    ) as Record<keyof Settings, z.ZodOptional<z.ZodNumber | z.ZodArray<z.ZodNumber>>>,
  )
  .strict();

@ApiTags('Paramètres')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Paramètres en vigueur (seuils, délais d’impayés, rappels) et valeurs du cahier des charges' })
  get() {
    return this.settings.describe();
  }

  @Get('integrations')
  @Roles('super_admin', 'support', 'finance', 'iot_technician')
  @ApiOperation({ summary: 'État des services branchés : SMS, paiement, cartes, réception des colliers (jamais de secret)' })
  integrations() {
    const env = this.config.get('NODE_ENV', { infer: true });
    return {
      environment: env,
      sms: { provider: this.config.get('SMS_PROVIDER', { infer: true }), live: false },
      payment: { provider: this.config.get('PAYMENT_PROVIDER', { infer: true }), live: false, methods: ['wave', 'orange_money'] },
      maps: { provider: 'openstreetmap', live: true },
      collars: { ingest: 'http', live: true },
    };
  }

  @Patch()
  @Roles('super_admin')
  @ApiOperation({ summary: 'Super admin : modifier des paramètres (bornés, audités, appliqués aussitôt)' })
  update(@CurrentUser() user: AuthUser, @Body(new ZodPipe(Patch_)) body: Partial<Settings>) {
    return this.settings.update(user, body);
  }
}
