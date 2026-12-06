import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service.js';
import { randomToken } from './crypto.js';

export interface MfaChallenge {
  userId: string;
  /** Présent pendant l'activation : secret proposé, pas encore enregistré. */
  pendingSecret?: string;
  attempts: number;
}

const TTL_SECONDS = 5 * 60;
const MAX_ATTEMPTS = 5;

/** Étape intermédiaire « mot de passe correct, code 2FA attendu » (5 min, 5 essais). */
@Injectable()
export class MfaService {
  constructor(private readonly redis: RedisService) {}

  async create(userId: string, pendingSecret?: string): Promise<string> {
    const id = randomToken(24);
    const c: MfaChallenge = { userId, attempts: 0, ...(pendingSecret ? { pendingSecret } : {}) };
    await this.redis.client.set(`mfa:${id}`, JSON.stringify(c), 'EX', TTL_SECONDS);
    return id;
  }

  async get(id: string): Promise<MfaChallenge | null> {
    const raw = await this.redis.client.get(`mfa:${id}`);
    return raw ? (JSON.parse(raw) as MfaChallenge) : null;
  }

  /** Comptabilise un échec ; retourne false si le défi est épuisé (supprimé). */
  async fail(id: string, c: MfaChallenge): Promise<boolean> {
    c.attempts += 1;
    if (c.attempts >= MAX_ATTEMPTS) {
      await this.redis.client.del(`mfa:${id}`);
      return false;
    }
    await this.redis.client.set(`mfa:${id}`, JSON.stringify(c), 'KEEPTTL');
    return true;
  }

  async consume(id: string): Promise<void> {
    await this.redis.client.del(`mfa:${id}`);
  }

  /** Refuse la réutilisation d'un même code TOTP (même pas de 30 s) pendant 2 minutes. */
  async markTotpStepUsed(userId: string, step: number): Promise<boolean> {
    const res = await this.redis.client.set(`totp-used:${userId}:${step}`, '1', 'EX', 120, 'NX');
    return res === 'OK';
  }
}
