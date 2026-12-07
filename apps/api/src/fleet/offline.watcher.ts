import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FLEET_RULES, HERD_RULES } from '@xellou/shared';
import { AlertRaiser } from '../alerts/alert-raiser.service.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { FleetService } from './fleet.service.js';

const MIN = 60_000;

/**
 * Vérification périodique (docs/02 §6.4) : un collier porté qui se tait au‑delà du délai
 * lève une alerte « pas de signal » ; les commandes trop anciennes expirent.
 * Désactivée pendant les tests automatiques (appelée directement par eux).
 */
@Injectable()
export class OfflineWatcher implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Surveillance');
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertRaiser,
    private readonly fleet: FleetService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(() => {
      this.check().catch((e: unknown) => this.log.error(e));
    }, FLEET_RULES.offlineCheckEveryMin * MIN);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async check(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - HERD_RULES.collarOfflineAfterMin * MIN);
    const silent = await this.prisma.device.findMany({
      where: { state: 'active', lastSeenAt: { lt: cutoff } },
      select: {
        id: true,
        lastSeenAt: true,
        assignments: {
          where: { endedAt: null },
          take: 1,
          select: { animal: { select: { id: true, farmId: true, lifeStatus: true } } },
        },
      },
    });
    let raised = 0;
    for (const d of silent) {
      const animal = d.assignments[0]?.animal;
      if (!animal || animal.lifeStatus === 'sold' || animal.lifeStatus === 'dead') continue;
      const id = await this.alerts.raise({
        type: 'offline',
        farmId: animal.farmId,
        animalId: animal.id,
        deviceId: d.id,
        details: { silentHours: Math.floor((now.getTime() - d.lastSeenAt!.getTime()) / 3600_000) },
        at: now,
      });
      if (id) raised++;
    }
    await this.fleet.expireOld();
    return raised;
  }
}
