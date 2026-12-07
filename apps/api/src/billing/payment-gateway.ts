import { createHmac } from 'node:crypto';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { safeEqual } from '../auth/crypto.js';

export type MobileMoney = 'wave' | 'orange_money';

/** Ce que le fournisseur nous dit d'un paiement (après vérification de la signature). */
export interface PaymentEvent {
  externalRef: string;
  status: 'confirmed' | 'failed';
  amountFcfa: number;
  reason?: string;
}

/**
 * Fournisseur de paiement Mobile Money (docs/02 §8) : un adaptateur par fournisseur derrière
 * la même interface. Le bac à sable (sandbox) sert au développement et aux démonstrations ;
 * les adaptateurs Wave Business et Orange Money se brancheront ici après la signature
 * des contrats marchands (R‑10).
 */
export interface PaymentGateway {
  readonly name: 'sandbox';
  /** Demande de paiement : l'éleveur valide ensuite sur son téléphone. */
  createCheckout(p: { id: string; provider: MobileMoney; amountFcfa: number; payerPhone: string | null }): Promise<{
    externalRef: string;
  }>;
  /** Vérifie la signature d'une notification et la lit. Rejette tout message non signé. */
  verifyWebhook(provider: MobileMoney, raw: Buffer, signature: string | undefined): PaymentEvent;
  /** Signature d'un corps (bac à sable : simulation de la notification du fournisseur). */
  sign(raw: Buffer): string;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

const Event = z.object({
  reference: z.string().min(1).max(100),
  status: z.enum(['confirmed', 'failed']),
  amount: z.number().int().positive(),
  reason: z.string().max(200).optional(),
});

/** Bac à sable : aucun argent ne circule, mais le chemin est le même qu'en réel (signature HMAC, idempotence). */
export class SandboxGateway implements PaymentGateway {
  readonly name = 'sandbox' as const;

  constructor(private readonly secret: string) {}

  async createCheckout(p: { id: string; provider: MobileMoney }) {
    const prefix = p.provider === 'wave' ? 'SBX-WAVE' : 'SBX-OM';
    return { externalRef: `${prefix}-${p.id.replace(/-/g, '').slice(0, 12).toUpperCase()}` };
  }

  sign(raw: Buffer): string {
    return createHmac('sha256', this.secret).update(raw).digest('hex');
  }

  verifyWebhook(_provider: MobileMoney, raw: Buffer, signature: string | undefined): PaymentEvent {
    if (!signature || !safeEqual(signature, this.sign(raw))) {
      throw new UnauthorizedException({ message: 'Signature invalide.', code: 'unauthorized' });
    }
    let body: unknown;
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new BadRequestException({ message: 'Notification illisible.', code: 'validation_failed' });
    }
    const e = Event.safeParse(body);
    if (!e.success) throw new BadRequestException({ message: 'Notification illisible.', code: 'validation_failed' });
    return { externalRef: e.data.reference, status: e.data.status, amountFcfa: e.data.amount, reason: e.data.reason };
  }
}
