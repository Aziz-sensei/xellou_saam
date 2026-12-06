import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.js';

/** Client Redis partagé (cache, files de tâches BullMQ au lot 6, diffusion temps réel). */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  readonly client: Redis;

  constructor(config: ConfigService<Env, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.client.on('error', () => undefined); // l'état est remonté par /health, pas par des exceptions non gérées
  }

  /** Connexion dès le démarrage ; si Redis est indisponible, l'API démarre quand même et /health le signale. */
  async onModuleInit() {
    await this.client.connect().catch(() => undefined);
  }

  async ping(): Promise<boolean> {
    if (this.client.status === 'wait' || this.client.status === 'end')
      await this.client.connect().catch(() => undefined);
    return (await this.client.ping().catch(() => null)) === 'PONG';
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }
}
