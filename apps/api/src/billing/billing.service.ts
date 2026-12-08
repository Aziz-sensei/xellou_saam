import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  daysRemaining,
  isReduced,
  paidUntilAfterPayment,
  paymentReceivedSmsText,
  paymentReminderSmsText,
  paymentReminderStage,
  rechargeQuote,
  subscriptionState,
  subscriptionStateSmsText,
  tierFor,
  monthlyTotalFcfa,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { PaymentStatus, SubscriptionState } from '../generated/prisma/enums.js';
import type { Env } from '../config/env.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from '../access/access.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService, rooms } from '../realtime/realtime.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { PAYMENT_GATEWAY, type MobileMoney, type PaymentEvent, type PaymentGateway } from './payment-gateway.js';

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(Math.floor(d.getTime() / DAY) * DAY);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
/** Une demande de paiement non validée est réutilisée pendant 15 min (pas de double débit au double clic). */
const PENDING_REUSE_MS = 15 * 60_000;

const PAYMENT_SELECT = {
  id: true,
  provider: true,
  amountFcfa: true,
  days: true,
  status: true,
  externalRef: true,
  failureReason: true,
  createdAt: true,
  confirmedAt: true,
  refundedAt: true,
  farmId: true,
  transferId: true,
} as const;

/** Appelé quand les frais d'un transfert de propriété sont payés (RG‑13, TransfersService). */
export type TransferPaidHandler = (transferId: string, paymentId: string, now: Date) => Promise<void>;

const NOT_FOUND = () => new NotFoundException({ message: 'Paiement introuvable.', code: 'payment_not_found' });
const FARM_NOT_FOUND = () => new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
const NO_ANIMALS = () =>
  new ConflictException({ message: 'Aucune bête ne porte de collier : rien à payer.', code: 'no_equipped_animals' });

/** Bêtes équipées = bêtes actives qui portent un collier (base de facturation, CDC §7B). */
const EQUIPPED = { lifeStatus: 'active', assignments: { some: { endedAt: null } } } as const;

/**
 * Abonnements et paiements (M9) : crédit‑jours prépayé (grand livre append‑only), paiements Mobile Money
 * idempotents, transitions d'état (rappel → mode réduit J+5 → ligne suspendue J+10 → réactivation au paiement).
 * Décisions R‑11, R‑12, R‑14, R‑24 du 07/12/2026 (docs/06 « Ajouts du lot 8 »).
 */
@Injectable()
export class BillingService {
  private readonly log = new Logger('Abonnements');
  private readonly payLink: string;
  private onTransferPaid: TransferPaidHandler | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly settings: SettingsService,
    config: ConfigService<Env, true>,
  ) {
    this.payLink = `${config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/$/, '')}/eleveur/payer`;
  }

  /** Branché par TransfersService (évite une dépendance circulaire). */
  setTransferHandler(fn: TransferPaidHandler) {
    this.onTransferPaid = fn;
  }

  get sandbox() {
    return this.gateway.name === 'sandbox';
  }

  equipped(farmId: string) {
    return this.prisma.animal.count({ where: { farmId, ...EQUIPPED } });
  }

  // ───────────── éleveur (B8) ─────────────

  async summary(farmId: string, now = new Date()) {
    const farm = await this.prisma.farm.findUnique({
      where: { id: farmId },
      select: { id: true, subscription: { select: { state: true, paidUntil: true } } },
    });
    if (!farm) throw FARM_NOT_FOUND();
    const [equipped, payments] = await Promise.all([
      this.equipped(farmId),
      this.prisma.payment.findMany({
        // Les frais de transfert (RG‑13) ne sont pas des paiements d'abonnement.
        where: { farmId, transferId: null },
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: PAYMENT_SELECT,
      }),
    ]);
    const sub = farm.subscription;
    const pending = payments.find(
      (p) => p.status === 'pending' && now.getTime() - p.createdAt.getTime() < PENDING_REUSE_MS,
    );
    return {
      farmId,
      state: sub?.state ?? null,
      paidUntil: sub?.paidUntil ?? null,
      daysLeft: sub ? daysRemaining(sub.paidUntil, now) : null,
      reduced: isReduced(sub?.state ?? null),
      equippedAnimals: equipped,
      pricePerAnimalFcfa: equipped ? tierFor(equipped).pricePerAnimalMonthFcfa : null,
      quote: rechargeQuote(equipped),
      sandbox: this.sandbox,
      pending: pending ? this.out(pending) : null,
      payments: payments.filter((p) => p.status !== 'pending').map((p) => this.out(p)),
    };
  }

  /** Demande de paiement d'un mois pour la ferme. Idempotente (en‑tête Idempotency‑Key, ou demande récente). */
  async checkout(user: AuthUser, farmId: string, provider: MobileMoney, idempotencyKey?: string, now = new Date()) {
    if (idempotencyKey) {
      const same = await this.prisma.payment.findUnique({ where: { idempotencyKey }, select: PAYMENT_SELECT });
      if (same && same.farmId === farmId) return this.out(same);
    }
    const quote = rechargeQuote(await this.equipped(farmId));
    if (!quote) throw NO_ANIMALS();
    const recent = await this.prisma.payment.findFirst({
      where: {
        farmId,
        transferId: null,
        provider,
        status: 'pending',
        amountFcfa: quote.amountFcfa,
        createdAt: { gte: new Date(now.getTime() - PENDING_REUSE_MS) },
      },
      orderBy: { createdAt: 'desc' },
      select: PAYMENT_SELECT,
    });
    if (recent) return this.out(recent);
    const [payer, sub] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } }),
      this.prisma.subscription.findUnique({ where: { farmId }, select: { id: true } }),
    ]);
    const p = await this.prisma.payment.create({
      data: {
        farmId,
        userId: user.id,
        subscriptionId: sub?.id ?? null,
        provider,
        amountFcfa: quote.amountFcfa,
        days: quote.days,
        payerPhone: payer?.phone ?? null,
        idempotencyKey: idempotencyKey ?? null,
      },
      select: { id: true },
    });
    const { externalRef } = await this.gateway.createCheckout({
      id: p.id,
      provider,
      amountFcfa: quote.amountFcfa,
      payerPhone: payer?.phone ?? null,
    });
    const saved = await this.prisma.payment.update({ where: { id: p.id }, data: { externalRef }, select: PAYMENT_SELECT });
    return this.out(saved);
  }

  /**
   * Demande de paiement des frais d'un transfert (RG‑13), au nom de l'acheteur et sur sa ferme.
   * Idempotente comme un paiement d'abonnement. Les contrôles métier sont faits par TransfersService.
   */
  async transferCheckout(
    user: AuthUser,
    t: { transferId: string; farmId: string; amountFcfa: number },
    provider: MobileMoney,
    idempotencyKey?: string,
    now = new Date(),
  ) {
    if (idempotencyKey) {
      const same = await this.prisma.payment.findUnique({ where: { idempotencyKey }, select: PAYMENT_SELECT });
      if (same && same.transferId === t.transferId) return this.out(same);
    }
    const recent = await this.prisma.payment.findFirst({
      where: {
        transferId: t.transferId,
        provider,
        status: 'pending',
        createdAt: { gte: new Date(now.getTime() - PENDING_REUSE_MS) },
      },
      orderBy: { createdAt: 'desc' },
      select: PAYMENT_SELECT,
    });
    if (recent) return this.out(recent);
    const payer = await this.prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } });
    const p = await this.prisma.payment.create({
      data: {
        farmId: t.farmId,
        userId: user.id,
        transferId: t.transferId,
        provider,
        amountFcfa: t.amountFcfa,
        payerPhone: payer?.phone ?? null,
        idempotencyKey: idempotencyKey ?? null,
      },
      select: { id: true },
    });
    const { externalRef } = await this.gateway.createCheckout({
      id: p.id,
      provider,
      amountFcfa: t.amountFcfa,
      payerPhone: payer?.phone ?? null,
    });
    const saved = await this.prisma.payment.update({ where: { id: p.id }, data: { externalRef }, select: PAYMENT_SELECT });
    return this.out(saved);
  }

  /** Paiement de frais de transfert en attente, récent (pour ne pas annuler une vente en plein paiement). */
  hasPendingTransferPayment(transferId: string, now = new Date()) {
    return this.prisma.payment
      .count({
        where: { transferId, status: 'pending', createdAt: { gte: new Date(now.getTime() - PENDING_REUSE_MS) } },
      })
      .then((n) => n > 0);
  }

  async payment(user: AuthUser, id: string) {
    const p = await this.prisma.payment.findUnique({ where: { id }, select: PAYMENT_SELECT });
    if (!p?.farmId || !(await this.access.canAccessFarm(user, p.farmId))) throw NOT_FOUND();
    return this.out(p);
  }

  /** Bac à sable : simule la validation (ou le refus) sur le téléphone, par le même chemin signé qu'un vrai fournisseur. */
  async sandboxSettle(user: AuthUser, id: string, outcome: 'confirmed' | 'failed') {
    if (!this.sandbox) throw NOT_FOUND();
    const p = await this.prisma.payment.findUnique({ where: { id }, select: PAYMENT_SELECT });
    if (!p?.farmId || !p.externalRef || !(await this.access.canAccessFarm(user, p.farmId))) throw NOT_FOUND();
    const raw = Buffer.from(
      JSON.stringify({
        reference: p.externalRef,
        status: outcome,
        amount: p.amountFcfa,
        ...(outcome === 'failed' ? { reason: 'Refusé sur le téléphone' } : {}),
      }),
    );
    await this.webhook(p.provider, raw, this.gateway.sign(raw));
    return this.payment(user, id);
  }

  // ───────────── notifications des fournisseurs ─────────────

  async webhook(provider: MobileMoney, raw: Buffer, signature: string | undefined) {
    return this.apply(provider, this.gateway.verifyWebhook(provider, raw, signature));
  }

  /** Applique une notification de paiement, une seule fois même si le fournisseur la renvoie (idempotence). */
  async apply(provider: MobileMoney, ev: PaymentEvent, now = new Date()) {
    const p = await this.prisma.payment.findUnique({ where: { externalRef: ev.externalRef }, select: PAYMENT_SELECT });
    if (!p || p.provider !== provider || !p.farmId) throw NOT_FOUND();
    if (p.status !== 'pending') return { id: p.id, status: p.status, duplicate: true };
    const farmId = p.farmId;

    if (ev.status === 'failed' || ev.amountFcfa !== p.amountFcfa) {
      const reason = ev.status === 'failed' ? (ev.reason ?? 'Refusé') : 'Montant différent de la demande';
      await this.prisma.payment.updateMany({
        where: { id: p.id, status: 'pending' },
        data: { status: 'failed', failureReason: reason },
      });
      if (ev.status === 'confirmed') this.log.warn(`Paiement ${p.id} : montant ${ev.amountFcfa} ≠ ${p.amountFcfa}`);
      await this.publish(farmId, { paymentId: p.id, status: 'failed', transferId: p.transferId });
      return { id: p.id, status: 'failed' as PaymentStatus, duplicate: false };
    }

    if (p.transferId) {
      // Frais de transfert (RG‑13) : aucun jour d'abonnement ; le passeport change de propriétaire.
      const claimed = await this.prisma.payment.updateMany({
        where: { id: p.id, status: 'pending' },
        data: { status: 'confirmed', confirmedAt: now },
      });
      if (claimed.count !== 1) return { id: p.id, status: 'confirmed' as PaymentStatus, duplicate: true };
      if (this.onTransferPaid) {
        await this.onTransferPaid(p.transferId, p.id, now).catch((e: unknown) => this.log.error(e));
      } else {
        this.log.error(`Paiement ${p.id} : aucun gestionnaire de transfert branché`);
      }
      await this.publish(farmId, { paymentId: p.id, status: 'confirmed', transferId: p.transferId });
      return { id: p.id, status: 'confirmed' as PaymentStatus, duplicate: false };
    }

    const days = p.days ?? 30;
    const { suspendedAfterDaysPastDue } = await this.settings.get();
    const paidUntil = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: p.id, status: 'pending' },
        data: { status: 'confirmed', confirmedAt: now },
      });
      if (claimed.count !== 1) return null;
      const sub = await tx.subscription.findUnique({ where: { farmId }, select: { id: true, paidUntil: true } });
      const until = paidUntilAfterPayment(sub?.paidUntil ?? null, days, now, suspendedAfterDaysPastDue);
      const s = sub
        ? await tx.subscription.update({ where: { id: sub.id }, data: { paidUntil: until }, select: { id: true } })
        : await tx.subscription.create({ data: { farmId, paidUntil: until, state: 'active' }, select: { id: true } });
      await tx.payment.update({ where: { id: p.id }, data: { subscriptionId: s.id } });
      await tx.creditLedgerEntry.create({
        data: { subscriptionId: s.id, deltaDays: days, reason: 'payment', paymentId: p.id, at: now },
      });
      return until;
    });
    if (!paidUntil) return { id: p.id, status: 'confirmed' as PaymentStatus, duplicate: true };

    // Réactivation immédiate (RG‑18) : état, ligne des colliers, écrans ouverts.
    await this.applyState(farmId, now, null);
    await this.notifications
      .toFarmOwner(
        farmId,
        'billing.received',
        { kind: 'billing', event: 'received', amountFcfa: p.amountFcfa, days, paidUntil: paidUntil.toISOString() },
        paymentReceivedSmsText(p.amountFcfa, days, paidUntil),
      )
      .catch((e: unknown) => this.log.error(e));
    await this.publish(farmId, { paymentId: p.id, status: 'confirmed' });
    return { id: p.id, status: 'confirmed' as PaymentStatus, duplicate: false };
  }

  // ───────────── états et rappels (tâche planifiée) ─────────────

  /**
   * Recalcule l'état d'un abonnement d'après son échéance et applique les conséquences :
   * J+10 → ligne des colliers suspendue ; retour à jour → ligne rétablie. Chaque changement est audité.
   */
  async applyState(farmId: string, now: Date, actor: AuthUser | null): Promise<SubscriptionState | null> {
    const sub = await this.prisma.subscription.findUnique({
      where: { farmId },
      select: { id: true, state: true, paidUntil: true },
    });
    if (!sub) return null;
    const S = await this.settings.get();
    const next = subscriptionState(-daysRemaining(sub.paidUntil, now), S);
    if (next === sub.state) return next;
    await this.prisma.subscription.update({ where: { id: sub.id }, data: { state: next } });
    let sims = 0;
    if (next === 'suspended') {
      sims = (
        await this.prisma.device.updateMany({
          where: { simActive: true, assignments: { some: { endedAt: null, animal: { farmId } } } },
          data: { simActive: false, simBillingSuspended: true },
        })
      ).count;
    } else if (sub.state === 'suspended') {
      // Seules les lignes coupées par l'abonnement sont rétablies (jamais une coupure manuelle).
      sims = (
        await this.prisma.device.updateMany({
          where: { simBillingSuspended: true, assignments: { some: { animal: { farmId } } } },
          data: { simActive: true, simBillingSuspended: false },
        })
      ).count;
    }
    await this.prisma.auditLog.create({
      data: {
        actorId: actor?.id ?? null,
        action: 'subscription.state_changed',
        entity: 'subscription',
        entityId: sub.id,
        data: { farmId, from: sub.state, to: next, sims },
      },
    });
    this.log.log(`Ferme ${farmId} : ${sub.state} → ${next}${sims ? ` (${sims} ligne(s))` : ''}`);
    if (next === 'degraded' || next === 'suspended') {
      await this.notifications
        .toFarmOwner(
          farmId,
          `billing.${next}`,
          { kind: 'billing', event: next, paidUntil: sub.paidUntil.toISOString() },
          subscriptionStateSmsText(next, this.payLink, S.suspendedAfterDaysPastDue),
          `state:${sub.id}:${dayKey(sub.paidUntil)}:${next}`,
        )
        .catch((e: unknown) => this.log.error(e));
    }
    await this.publish(farmId, { state: next });
    return next;
  }

  /** Passe sur tous les abonnements : états (J+5, J+10) et rappels J‑5, J‑2, J0, J+3 (jamais deux fois). */
  async sweep(now = new Date()) {
    const subs = await this.prisma.subscription.findMany({ select: { id: true, farmId: true, paidUntil: true } });
    const S = await this.settings.get();
    let changed = 0;
    let reminders = 0;
    for (const s of subs) {
      const before = await this.prisma.subscription.findUnique({ where: { id: s.id }, select: { state: true } });
      const after = await this.applyState(s.farmId, now, null);
      if (after !== before?.state) changed++;
      const stage = paymentReminderStage(s.paidUntil, now, S.reminderDaysLeft);
      if (stage === null) continue;
      const quote = rechargeQuote(await this.equipped(s.farmId));
      if (!quote) continue;
      const sent = await this.notifications.toFarmOwner(
        s.farmId,
        'billing.reminder',
        {
          kind: 'billing',
          event: 'reminder',
          daysLeft: stage,
          amountFcfa: quote.amountFcfa,
          paidUntil: s.paidUntil.toISOString(),
        },
        paymentReminderSmsText(stage, quote.amountFcfa, s.paidUntil, this.payLink, S.degradedAfterDaysPastDue),
        `pay:${s.id}:${dayKey(s.paidUntil)}:${stage}`,
      );
      if (sent) reminders++;
    }
    return { changed, reminders };
  }

  // ───────────── équipe (A8) ─────────────

  async list(q: { state?: SubscriptionState | 'none'; q?: string }, now = new Date()) {
    const farms = await this.prisma.farm.findMany({
      where: q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { owner: { fullName: { contains: q.q, mode: 'insensitive' } } },
              { owner: { phone: { contains: q.q.replace(/\s/g, '') } } },
            ],
          }
        : {},
      select: {
        id: true,
        name: true,
        region: true,
        owner: { select: { id: true, fullName: true, phone: true } },
        subscription: { select: { id: true, state: true, paidUntil: true } },
        _count: { select: { animals: { where: EQUIPPED } } },
      },
    });
    const all = farms
      .filter((f) => f.subscription || f._count.animals > 0)
      .map((f) => {
        const n = f._count.animals;
        return {
          farmId: f.id,
          farmName: f.name,
          region: f.region,
          owner: f.owner,
          equippedAnimals: n,
          pricePerAnimalFcfa: n ? tierFor(n).pricePerAnimalMonthFcfa : null,
          monthlyFcfa: n ? monthlyTotalFcfa(n) : 0,
          state: f.subscription?.state ?? null,
          paidUntil: f.subscription?.paidUntil ?? null,
          daysLeft: f.subscription ? daysRemaining(f.subscription.paidUntil, now) : null,
        };
      });
    const ORDER: Record<string, number> = { suspended: 0, degraded: 1, overdue: 2, none: 3, active: 4 };
    const counts = { active: 0, overdue: 0, degraded: 0, suspended: 0, none: 0 };
    for (const f of all) counts[f.state ?? 'none']++;
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const collected = await this.prisma.payment.aggregate({
      where: { status: 'confirmed', confirmedAt: { gte: monthStart } },
      _sum: { amountFcfa: true },
    });
    const items = all
      .filter((f) => !q.state || (f.state ?? 'none') === q.state)
      .sort(
        (a, b) =>
          ORDER[a.state ?? 'none']! - ORDER[b.state ?? 'none']! ||
          (a.daysLeft ?? 0) - (b.daysLeft ?? 0) ||
          a.farmName.localeCompare(b.farmName),
      );
    return {
      items,
      counts,
      // Revenu mensuel récurrent : fermes à jour ou en simple retard (le mode réduit n'est plus compté).
      mrrFcfa: all.filter((f) => f.state === 'active' || f.state === 'overdue').reduce((s, f) => s + f.monthlyFcfa, 0),
      collectedThisMonthFcfa: collected._sum.amountFcfa ?? 0,
    };
  }

  async payments(q: { status?: PaymentStatus; provider?: MobileMoney; farmId?: string; limit: number }) {
    const rows = await this.prisma.payment.findMany({
      where: { status: q.status, provider: q.provider, farmId: q.farmId },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
      select: { ...PAYMENT_SELECT, farm: { select: { name: true, owner: { select: { fullName: true } } } } },
    });
    return rows.map(({ farm, ...p }) => ({ ...this.out(p), farmName: farm?.name ?? null, ownerName: farm?.owner.fullName ?? null }));
  }

  /** Relance immédiate (SMS + message), en plus du calendrier automatique. */
  async remindNow(actor: AuthUser, farmId: string, now = new Date()) {
    const sub = await this.prisma.subscription.findUnique({ where: { farmId }, select: { id: true, paidUntil: true } });
    if (!(await this.prisma.farm.count({ where: { id: farmId } }))) throw FARM_NOT_FOUND();
    const quote = rechargeQuote(await this.equipped(farmId));
    if (!quote) throw NO_ANIMALS();
    const paidUntil = sub?.paidUntil ?? startOfDay(now);
    const daysLeft = daysRemaining(paidUntil, now);
    const { degradedAfterDaysPastDue } = await this.settings.get();
    const sent = await this.notifications.toFarmOwner(
      farmId,
      'billing.reminder',
      { kind: 'billing', event: 'reminder', daysLeft, amountFcfa: quote.amountFcfa, paidUntil: paidUntil.toISOString() },
      paymentReminderSmsText(daysLeft, quote.amountFcfa, paidUntil, this.payLink, degradedAfterDaysPastDue),
    );
    if (!sent) throw new ConflictException({ message: 'L’éleveur n’a pas de compte actif.', code: 'owner_inactive' });
    await this.audit(actor, 'subscription.reminded', sub?.id ?? null, { farmId });
    return { sent: true };
  }

  /** Geste commercial ou correction : ajoute (ou retire) des jours, inscrit au grand livre et au journal d'audit. */
  async adjust(actor: AuthUser, farmId: string, days: number, note: string, now = new Date()) {
    if (!(await this.prisma.farm.count({ where: { id: farmId } }))) throw FARM_NOT_FOUND();
    const sub = await this.prisma.subscription.findUnique({ where: { farmId }, select: { id: true, paidUntil: true } });
    if (!sub && days < 0) {
      throw new ConflictException({ message: 'Aucun abonnement : impossible de retirer des jours.', code: 'no_subscription' });
    }
    const s = await this.prisma.$transaction(async (tx) => {
      const until = sub
        ? new Date(sub.paidUntil.getTime() + days * DAY)
        : new Date(startOfDay(now).getTime() + days * DAY);
      const row = sub
        ? await tx.subscription.update({ where: { id: sub.id }, data: { paidUntil: until }, select: { id: true } })
        : await tx.subscription.create({ data: { farmId, paidUntil: until, state: 'active' }, select: { id: true } });
      await tx.creditLedgerEntry.create({
        data: { subscriptionId: row.id, deltaDays: days, reason: 'adjustment', note, at: now },
      });
      return row;
    });
    await this.audit(actor, 'subscription.adjusted', s.id, { farmId, days, note });
    await this.applyState(farmId, now, actor);
    await this.publish(farmId, {});
    return this.summary(farmId, now);
  }

  /**
   * Remboursement d'un paiement confirmé : les jours achetés sont retirés. Bac à sable : aucun argent
   * ne circule ; l'adaptateur réel demandera le remboursement au fournisseur.
   */
  async refund(actor: AuthUser, paymentId: string, note: string, now = new Date()) {
    const p = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: { ...PAYMENT_SELECT, subscriptionId: true, ledgerEntry: { select: { deltaDays: true } } },
    });
    if (!p) throw NOT_FOUND();
    if (p.transferId && p.status === 'confirmed') return this.refundTransferFee(actor, p, note, now);
    if (p.status !== 'confirmed' || !p.subscriptionId || !p.farmId) {
      throw new ConflictException({ message: 'Seul un paiement confirmé peut être remboursé.', code: 'payment_not_refundable' });
    }
    const days = p.ledgerEntry?.deltaDays ?? p.days ?? 0;
    const subscriptionId = p.subscriptionId;
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: p.id, status: 'confirmed' },
        data: { status: 'refunded', refundedAt: now },
      });
      if (claimed.count !== 1) return false;
      const sub = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId }, select: { paidUntil: true } });
      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { paidUntil: new Date(sub.paidUntil.getTime() - days * DAY) },
      });
      await tx.creditLedgerEntry.create({
        data: { subscriptionId, deltaDays: -days, reason: 'refund', note: `${p.externalRef ?? p.id} — ${note}`, at: now },
      });
      return true;
    });
    if (!done) {
      throw new ConflictException({ message: 'Seul un paiement confirmé peut être remboursé.', code: 'payment_not_refundable' });
    }
    await this.audit(actor, 'payment.refunded', subscriptionId, { paymentId: p.id, amountFcfa: p.amountFcfa, days, note });
    await this.applyState(p.farmId, now, actor);
    await this.publish(p.farmId, { paymentId: p.id, status: 'refunded' });
    const out = await this.prisma.payment.findUniqueOrThrow({ where: { id: p.id }, select: PAYMENT_SELECT });
    return this.out(out);
  }

  /**
   * Frais de transfert (RG‑13) : remboursables seulement si la bête n'a pas changé de propriétaire
   * grâce à ce paiement (vente annulée pendant la validation, par exemple).
   */
  private async refundTransferFee(
    actor: AuthUser,
    p: { id: string; transferId: string | null; amountFcfa: number; farmId: string | null },
    note: string,
    now: Date,
  ) {
    const used = await this.prisma.ownershipTransfer.count({ where: { paymentId: p.id, status: 'completed' } });
    if (used) {
      throw new ConflictException({
        message: 'Ces frais ont servi au changement de propriétaire : ils ne sont pas remboursables.',
        code: 'payment_not_refundable',
      });
    }
    const claimed = await this.prisma.payment.updateMany({
      where: { id: p.id, status: 'confirmed' },
      data: { status: 'refunded', refundedAt: now },
    });
    if (claimed.count !== 1) {
      throw new ConflictException({ message: 'Seul un paiement confirmé peut être remboursé.', code: 'payment_not_refundable' });
    }
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'payment.refunded',
        entity: 'transfer',
        entityId: p.transferId,
        data: { paymentId: p.id, amountFcfa: p.amountFcfa, note },
      },
    });
    if (p.farmId) await this.publish(p.farmId, { paymentId: p.id, status: 'refunded' });
    const out = await this.prisma.payment.findUniqueOrThrow({ where: { id: p.id }, select: PAYMENT_SELECT });
    return this.out(out);
  }

  // ───────────── outils ─────────────

  private out(p: Prisma.PaymentGetPayload<{ select: typeof PAYMENT_SELECT }>) {
    return {
      id: p.id,
      provider: p.provider,
      amountFcfa: p.amountFcfa,
      days: p.days,
      status: p.status,
      reference: p.externalRef,
      failureReason: p.failureReason,
      createdAt: p.createdAt,
      confirmedAt: p.confirmedAt,
      refundedAt: p.refundedAt,
      /** Frais de transfert de propriété (RG‑13) plutôt qu'un mois d'abonnement. */
      transferId: p.transferId,
    };
  }

  private async publish(farmId: string, data: object) {
    await this.realtime.publish('billing', [rooms.farm(farmId), rooms.staff], { farmId, ...data }).catch(() => undefined);
  }

  private async audit(actor: AuthUser, action: string, subscriptionId: string | null, data: Prisma.InputJsonObject) {
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, action, entity: 'subscription', entityId: subscriptionId, data },
    });
  }
}
