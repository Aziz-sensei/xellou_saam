import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';

export interface RateResult {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
}

/** Compteurs à fenêtre fixe dans Redis (partagés entre instances de l'API). */
@Injectable()
export class RateLimitService {
  constructor(private readonly redis: RedisService) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<RateResult> {
    const k = `rl:${key}`;
    const res = await this.redis.client
      .multi()
      .incr(k)
      .expire(k, windowSeconds, 'NX')
      .ttl(k)
      .exec();
    const count = Number(res?.[0]?.[1] ?? 0);
    const ttl = Number(res?.[2]?.[1] ?? windowSeconds);
    return { allowed: count <= limit, count, retryAfterSeconds: Math.max(ttl, 1) };
  }

  async peek(key: string): Promise<{ count: number; retryAfterSeconds: number }> {
    const k = `rl:${key}`;
    const [count, ttl] = await Promise.all([this.redis.client.get(k), this.redis.client.ttl(k)]);
    return { count: Number(count ?? 0), retryAfterSeconds: Math.max(ttl, 1) };
  }

  async reset(key: string): Promise<void> {
    await this.redis.client.del(`rl:${key}`);
  }
}
