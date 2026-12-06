import { Injectable, Logger } from '@nestjs/common';
import { maskSenegalPhone } from '@xellou/shared';
import { RedisService } from '../redis/redis.service.js';

/** Contrat d'un fournisseur SMS. Un vrai fournisseur (Orange, agrégateur local…) sera ajouté au lot 6 (D-07). */
export interface SmsProvider {
  send(toE164: string, text: string): Promise<void>;
}
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface DevSms {
  to: string;
  text: string;
  at: string;
}

/**
 * Simulation, pour le développement uniquement : aucun SMS n'est envoyé.
 * Le message est journalisé et conservé 10 min dans Redis pour l'écran de connexion (bandeau « mode démo »).
 */
@Injectable()
export class DevSmsProvider implements SmsProvider {
  private readonly logger = new Logger('SMS (simulation)');
  constructor(private readonly redis: RedisService) {}

  async send(to: string, text: string): Promise<void> {
    this.logger.log(`→ ${maskSenegalPhone(to)} : ${text}`);
    const key = `dev:sms:${to}`;
    const msg: DevSms = { to, text, at: new Date().toISOString() };
    await this.redis.client
      .multi()
      .lpush(key, JSON.stringify(msg))
      .ltrim(key, 0, 4)
      .expire(key, 600)
      .exec();
  }

  async outbox(to: string): Promise<DevSms[]> {
    const items = await this.redis.client.lrange(`dev:sms:${to}`, 0, 4);
    return items.map((s) => JSON.parse(s) as DevSms);
  }
}
