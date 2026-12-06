import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.js';

/** Client Redis partagé (cache, files de tâches BullMQ au lot 6, diffusion temps réel). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;

  constructor(config: ConfigService<Env, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.client.on('error', () => undefined); // l'état est remonté par /health, pas par des exceptions non gérées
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
