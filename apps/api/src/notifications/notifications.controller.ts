import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { NotificationsService } from './notifications.service.js';

const ListQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });
const ReadBody = z.object({ ids: z.array(z.uuid()).max(100).optional() });

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Mes messages (alertes, rappels de soins), les plus récents d’abord' })
  list(@CurrentUser() user: AuthUser, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.notifications.list(user.id, q.limit);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Nombre de messages non lus (cloche)' })
  async unread(@CurrentUser() user: AuthUser) {
    return { unread: await this.notifications.unread(user.id) };
  }

  @Post('read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Marquer comme lus (tous, ou une liste)' })
  read(@CurrentUser() user: AuthUser, @Body(new ZodPipe(ReadBody)) body: z.infer<typeof ReadBody>) {
    return this.notifications.markRead(user.id, body.ids);
  }
}
