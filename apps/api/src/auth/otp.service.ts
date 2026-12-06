import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_RULES } from '@xellou/shared';
import type { Env } from '../config/env.js';
import { RedisService } from '../redis/redis.service.js';
import { hmacSha256, randomDigits, safeEqual } from './crypto.js';
import { RateLimitService } from './rate-limit.service.js';
import { SMS_PROVIDER, type SmsProvider } from './sms.provider.js';

interface StoredOtp {
  hash: string;
  attempts: number;
}

export type OtpCheck =
  { ok: true } | { ok: false; reason: 'expired' | 'invalid' | 'locked'; attemptsLeft: number };

/** Codes à usage unique envoyés par SMS aux éleveurs. Seule une empreinte (HMAC) est stockée, 5 min. */
@Injectable()
export class OtpService {
  constructor(
    private readonly redis: RedisService,
    private readonly limits: RateLimitService,
    private readonly config: ConfigService<Env, true>,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  private key(phone: string) {
    return `otp:${phone}`;
  }

  private hash(phone: string, code: string) {
    return hmacSha256(this.config.get('OTP_PEPPER', { infer: true }), `${phone}:${code}`);
  }

  /** Vérifie les limites d'envoi (anti-abus), qu'un compte existe ou non. */
  async assertCanSend(phone: string, ip: string): Promise<void> {
    const cooldown = await this.limits.peek(`otp-cooldown:${phone}`);
    if (cooldown.count > 0) this.tooMany('otp_cooldown', cooldown.retryAfterSeconds);
    const perPhone = await this.limits.hit(
      `otp-hour:${phone}`,
      AUTH_RULES.otpMaxRequestsPerHour,
      3600,
    );
    if (!perPhone.allowed) this.tooMany('otp_too_many_requests', perPhone.retryAfterSeconds);
    const perIp = await this.limits.hit(`otp-ip:${ip}`, 30, 3600);
    if (!perIp.allowed) this.tooMany('otp_too_many_requests', perIp.retryAfterSeconds);
    await this.limits.hit(`otp-cooldown:${phone}`, 1, AUTH_RULES.otpResendCooldownSeconds);
  }

  async send(phone: string): Promise<void> {
    const code = randomDigits(AUTH_RULES.otpLength);
    const stored: StoredOtp = { hash: this.hash(phone, code), attempts: 0 };
    await this.redis.client.set(
      this.key(phone),
      JSON.stringify(stored),
      'EX',
      AUTH_RULES.otpTtlSeconds,
    );
    // Message court, chiffres séparés pour la lecture vocale ; jamais de lien (hameçonnage).
    await this.sms.send(phone, `Xellou Sam : votre code est ${code}. Ne le donnez à personne.`);
  }

  async check(phone: string, code: string): Promise<OtpCheck> {
    const key = this.key(phone);
    const raw = await this.redis.client.get(key);
    if (!raw) return { ok: false, reason: 'expired', attemptsLeft: 0 };
    const stored = JSON.parse(raw) as StoredOtp;
    if (stored.attempts >= AUTH_RULES.otpMaxAttempts)
      return { ok: false, reason: 'locked', attemptsLeft: 0 };
    if (safeEqual(stored.hash, this.hash(phone, code))) {
      await this.redis.client.del(key); // usage unique
      return { ok: true };
    }
    stored.attempts += 1;
    await this.redis.client.set(key, JSON.stringify(stored), 'KEEPTTL');
    const attemptsLeft = AUTH_RULES.otpMaxAttempts - stored.attempts;
    if (attemptsLeft <= 0) {
      await this.redis.client.del(key);
      return { ok: false, reason: 'locked', attemptsLeft: 0 };
    }
    return { ok: false, reason: 'invalid', attemptsLeft };
  }

  private tooMany(code: string, retryAfterSeconds: number): never {
    throw new HttpException(
      { message: 'Trop de demandes. Réessayez plus tard.', code, retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
