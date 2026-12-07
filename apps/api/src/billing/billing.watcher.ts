import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { BillingService } from './billing.service.js';

const EVERY_MS = 60 * 60_000;

/**
 * « Kill switch » planifié (docs/02 §8) : toutes les heures (et au démarrage), recalcule l'état des
 * abonnements (J+5 mode réduit, J+10 ligne suspendue) et envoie les rappels J‑5, J‑2, J0, J+3.
 * Désactivé pendant les tests automatiques (appelé directement par eux).
 */
@Injectable()
export class BillingWatcher implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Abonnements');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly billing: BillingService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    const run = () =>
      void this.billing
        .sweep()
        .then((r) => (r.changed || r.reminders) && this.log.log(`${r.changed} changement(s), ${r.reminders} rappel(s)`))
        .catch((e: unknown) => this.log.error(e));
    this.timer = setInterval(run, EVERY_MS);
    this.timer.unref();
    setTimeout(run, 8_000).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
