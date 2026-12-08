import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Server } from 'socket.io';
import { RedisService } from '../redis/redis.service.js';

/** Salons de diffusion (docs/02 §6.6) : une ferme, un utilisateur, ou toute l'équipe. */
export const rooms = {
  farm: (id: string) => `farm:${id}`,
  user: (id: string) => `user:${id}`,
  staff: 'staff',
} as const;

export type RealtimeEvent = 'alert' | 'notification' | 'herd' | 'billing' | 'transfer';

interface Envelope {
  event: RealtimeEvent;
  rooms: string[];
  data: unknown;
}

const CHANNEL = 'xs:realtime';
const HERD_THROTTLE_MS = 5_000;

/**
 * Diffusion temps réel. Les événements passent par Redis (pub/sub) pour atteindre
 * toutes les instances de l'API ; chaque instance les pousse à ses navigateurs connectés (Socket.IO).
 * Si Redis est indisponible, l'événement est diffusé directement par cette instance.
 */
@Injectable()
export class RealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Temps réel');
  private server?: Server;
  private sub?: Redis;
  private readonly lastHerd = new Map<string, number>();

  constructor(private readonly redis: RedisService) {}

  async onModuleInit() {
    this.sub = this.redis.client.duplicate();
    this.sub.on('error', () => undefined);
    this.sub.on('message', (_ch: string, raw: string) => {
      try {
        this.deliver(JSON.parse(raw) as Envelope);
      } catch {
        /* message illisible : ignoré */
      }
    });
    // Connexion d'abord : la file hors ligne est désactivée, un abonnement envoyé trop tôt serait perdu.
    // ioredis se réabonne seul après une coupure.
    try {
      await this.sub.connect();
      await this.sub.subscribe(CHANNEL);
    } catch {
      this.log.warn('Redis indisponible : diffusion locale');
    }
  }

  async onModuleDestroy() {
    this.sub?.disconnect();
  }

  attach(server: Server) {
    this.server = server;
  }

  async publish(event: RealtimeEvent, to: string[], data: unknown): Promise<void> {
    const env: Envelope = { event, rooms: to, data };
    const ok = this.sub?.status === 'ready' && this.redis.client.status === 'ready';
    if (ok) {
      const sent = await this.redis.client.publish(CHANNEL, JSON.stringify(env)).catch(() => null);
      if (sent !== null) return;
    }
    this.deliver(env);
  }

  /** « Le troupeau a bougé » : au plus un signal toutes les 5 s par ferme. */
  herdChanged(farmId: string): void {
    const now = Date.now();
    if (now - (this.lastHerd.get(farmId) ?? 0) < HERD_THROTTLE_MS) return;
    this.lastHerd.set(farmId, now);
    void this.publish('herd', [rooms.farm(farmId)], { farmId });
  }

  private deliver(env: Envelope) {
    if (!this.server || !env.rooms.length) return;
    this.server.to(env.rooms).emit(env.event, env.data);
  }
}
