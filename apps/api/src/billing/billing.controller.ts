import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { isStaffRole } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { CurrentUser, Public, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { BillingService } from './billing.service.js';

/** Consulter les abonnements : direction, finance, support (le technicien n'a pas accès aux montants). */
const BILLING_READERS = ['super_admin', 'finance', 'support'] as const;
/** Gestes qui changent l'argent ou les jours : super admin et finance. */
const BILLING_WRITERS = ['super_admin', 'finance'] as const;

const uuid = new ParseUUIDPipe({ version: '4', errorHttpStatusCode: 404 });
const Provider = z.enum(['wave', 'orange_money']);

const CheckoutBody = z.object({ provider: Provider });
const SandboxBody = z.object({ outcome: z.enum(['confirmed', 'failed']) });
const ListQuery = z.object({
  state: z.enum(['active', 'overdue', 'degraded', 'suspended', 'none']).optional(),
  q: z.string().trim().max(60).optional().transform((v) => v || undefined),
});
const PaymentsQuery = z.object({
  status: z.enum(['pending', 'confirmed', 'failed', 'refunded']).optional(),
  provider: Provider.optional(),
  farmId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
const AdjustBody = z.object({
  days: z
    .number()
    .int()
    .min(-365)
    .max(365)
    .refine((d) => d !== 0, 'Indiquez un nombre de jours'),
  note: z.string().trim().min(3, 'Expliquez la raison').max(300),
});
const RefundBody = z.object({ note: z.string().trim().min(3, 'Expliquez la raison').max(300) });
const IdemKey = z.string().trim().min(8).max(100).optional();

@ApiTags('Abonnements & paiements')
@ApiBearerAuth()
@Controller()
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly access: AccessService,
  ) {}

  // ───────────── éleveur (B8) ─────────────

  @Get('billing/farms/:farmId')
  @ApiOperation({ summary: 'Abonnement d’une ferme : jours payés, prix d’un mois, derniers paiements' })
  async summary(@CurrentUser() user: AuthUser, @Param('farmId', uuid) farmId: string) {
    await this.farm(user, farmId);
    return this.billing.summary(farmId);
  }

  @Post('billing/farms/:farmId/checkout')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Payer un mois avec Wave ou Orange Money (validation sur le téléphone de l’éleveur)' })
  async checkout(
    @CurrentUser() user: AuthUser,
    @Param('farmId', uuid) farmId: string,
    @Body(new ZodPipe(CheckoutBody)) body: z.infer<typeof CheckoutBody>,
    @Headers('idempotency-key') key: string | undefined,
  ) {
    if (isStaffRole(user.role)) {
      throw new ForbiddenException({ message: 'Seul l’éleveur paie son abonnement.', code: 'forbidden' });
    }
    await this.farm(user, farmId);
    const idem = IdemKey.safeParse(key);
    if (!idem.success) throw new BadRequestException({ message: 'Idempotency-Key invalide.', code: 'validation_failed' });
    return this.billing.checkout(user, farmId, body.provider, idem.data);
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'État d’un paiement (en attente, confirmé, refusé, remboursé)' })
  payment(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return this.billing.payment(user, id);
  }

  @Post('payments/:id/sandbox')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bac à sable : simuler la validation ou le refus sur le téléphone' })
  sandbox(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(SandboxBody)) body: z.infer<typeof SandboxBody>,
  ) {
    return this.billing.sandboxSettle(user, id, body.outcome);
  }

  // ───────────── fournisseurs ─────────────

  @Post('payments/webhooks/:provider')
  @Public()
  @HttpCode(200)
  @ApiHeader({ name: 'X-Signature', required: true, description: 'HMAC-SHA256 (hex) du corps brut' })
  @ApiOperation({ summary: 'Notification signée d’un fournisseur de paiement (idempotente)' })
  webhook(
    @Param('provider') provider: string,
    @Headers('x-signature') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
  ) {
    const p = Provider.safeParse(provider);
    if (!p.success) throw new NotFoundException({ message: 'Fournisseur inconnu.', code: 'not_found' });
    if (!req.rawBody) throw new BadRequestException({ message: 'Corps manquant.', code: 'validation_failed' });
    return this.billing.webhook(p.data, req.rawBody, signature);
  }

  // ───────────── équipe (A8) ─────────────

  @Get('billing/subscriptions')
  @Roles(...BILLING_READERS)
  @ApiOperation({ summary: 'Équipe : abonnements par état, revenu mensuel, encaissé ce mois' })
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.billing.list(q);
  }

  @Get('billing/payments')
  @Roles(...BILLING_READERS)
  @ApiOperation({ summary: 'Équipe : transactions Wave / Orange Money' })
  payments(@Query(new ZodPipe(PaymentsQuery)) q: z.infer<typeof PaymentsQuery>) {
    return this.billing.payments(q);
  }

  @Post('billing/farms/:farmId/remind')
  @Roles(...BILLING_READERS)
  @HttpCode(200)
  @ApiOperation({ summary: 'Équipe : relancer l’éleveur maintenant (SMS avec lien de paiement)' })
  remind(@CurrentUser() user: AuthUser, @Param('farmId', uuid) farmId: string) {
    return this.billing.remindNow(user, farmId);
  }

  @Post('billing/farms/:farmId/adjust')
  @Roles(...BILLING_WRITERS)
  @HttpCode(200)
  @ApiOperation({ summary: 'Équipe : ajouter ou retirer des jours (geste commercial, correction)' })
  adjust(
    @CurrentUser() user: AuthUser,
    @Param('farmId', uuid) farmId: string,
    @Body(new ZodPipe(AdjustBody)) body: z.infer<typeof AdjustBody>,
  ) {
    return this.billing.adjust(user, farmId, body.days, body.note);
  }

  @Post('payments/:id/refund')
  @Roles(...BILLING_WRITERS)
  @HttpCode(200)
  @ApiOperation({ summary: 'Équipe : rembourser un paiement confirmé (les jours achetés sont retirés)' })
  refund(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(RefundBody)) body: z.infer<typeof RefundBody>,
  ) {
    return this.billing.refund(user, id, body.note);
  }

  private async farm(user: AuthUser, farmId: string) {
    if (isStaffRole(user.role) && !(BILLING_READERS as readonly string[]).includes(user.role)) {
      throw new ForbiddenException({ message: 'Accès non autorisé pour ce compte.', code: 'forbidden' });
    }
    if (!(await this.access.canAccessFarm(user, farmId))) {
      throw new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
    }
  }
}
