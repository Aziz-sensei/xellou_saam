import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NOTIFICATION_RULES } from '@xellou/shared';
import type { Env } from '../config/env.js';
import { NotificationsService } from './notifications.service.js';

/**
 * Tâches périodiques des notifications : envoi groupé des SMS (toutes les 10 s)
 * et rappels de soins J‑7 / J‑1 / J0 (toutes les heures, et au démarrage).
 * Désactivées pendant les tests automatiques (appelées directement par eux).
 */
@Injectable()
export class NotificationsWatcher implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Notifications');
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    const every = (ms: number, fn: () => Promise<unknown>) => {
      const t = setInterval(() => void fn().catch((e: unknown) => this.log.error(e)), ms);
      t.unref();
      this.timers.push(t);
    };
    every(NOTIFICATION_RULES.smsFlushEverySec * 1000, () => this.notifications.flushSms());
    every(NOTIFICATION_RULES.reminderCheckEveryMin * 60_000, () => this.notifications.remind());
    setTimeout(() => void this.notifications.remind().catch((e: unknown) => this.log.error(e)), 5_000).unref();
  }

  onModuleDestroy() {
    for (const t of this.timers) clearInterval(t);
  }
}
