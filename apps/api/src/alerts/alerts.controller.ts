import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ALERT_SEVERITIES, ALERT_STATUS_LIST } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { ALERT_HANDLERS, type AlertAction, AlertsService } from './alerts.service.js';

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });
const note = z.string().trim().min(1, 'Message vide').max(500);

const ListQuery = z.object({
  status: z.enum(['open', 'closed', ...ALERT_STATUS_LIST]).default('open'),
  severity: z.enum(ALERT_SEVERITIES).optional(),
  farmId: z.uuid().optional(),
  animalId: z.uuid().optional(),
  mine: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  q: z.string().trim().max(60).optional().transform((v) => v || undefined),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const ActionBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('take') }),
  z.object({ action: z.literal('assign'), userId: z.uuid('Personne invalide') }),
  z.object({ action: z.literal('comment'), note }),
  z.object({ action: z.literal('escalate'), note: note.optional() }),
  z.object({ action: z.literal('resolve'), note: note.optional() }),
  z.object({ action: z.literal('false_alarm'), note: note.optional() }),
  z.object({ action: z.literal('reopen'), note: note.optional() }),
  z.object({ action: z.literal('acknowledge') }),
]);

@ApiTags('Alertes')
@ApiBearerAuth()
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @ApiOperation({ summary: 'Alertes visibles par le compte (filtres : statut, sévérité, ferme, bête, recherche)' })
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.alerts.list(user, q);
  }

  @Get('counts')
  @ApiOperation({ summary: 'Alertes ouvertes par sévérité (menu, cloche)' })
  counts(@CurrentUser() user: AuthUser) {
    return this.alerts.counts(user);
  }

  @Get('assignees')
  @Roles(...ALERT_HANDLERS)
  @ApiOperation({ summary: 'Équipe à qui confier une alerte' })
  assignees() {
    return this.alerts.assignees();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’une alerte : ce qui s’est passé, où est la bête, actions possibles' })
  get(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.alerts.get(user, id);
  }

  @Post(':id/actions')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Traiter une alerte : je m’en occupe, confier, commenter, escalader, résolue, fausse alerte, rouvrir ; éleveur : « j’ai vu », « c’est moi qui ai retiré le collier »',
  })
  act(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(ActionBody)) body: z.infer<typeof ActionBody>,
  ) {
    return this.alerts.act(user, id, body as AlertAction);
  }
}
