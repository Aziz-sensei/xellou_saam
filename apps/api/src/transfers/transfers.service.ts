import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  isSenegalMobile,
  maskSenegalPhone,
  normalizeSenegalPhone,
  TRANSFER_RULES,
  transferDoneSmsText,
  transferOfferSmsText,
} from '@xellou/shared';
import type { Env } from '../config/env.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccessService } from '../access/access.service.js';
import { BillingService } from '../billing/billing.service.js';
import type { MobileMoney } from '../billing/payment-gateway.js';
import { FleetService } from '../fleet/fleet.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeService, rooms } from '../realtime/realtime.service.js';
import { SettingsService } from '../settings/settings.service.js';

const DAY = 86_400_000;

const NOT_FOUND = () => new NotFoundException({ message: 'Vente introuvable.', code: 'transfer_not_found' });
const ANIMAL_NOT_FOUND = () => new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });
const NOT_PENDING = () =>
  new ConflictException({ message: 'Cette vente est déjà close (payée, annulée, refusée ou expirée).', code: 'transfer_closed' });
const PAYING = () =>
  new ConflictException({
    message: 'Un paiement des frais est en cours de validation : attendez quelques minutes.',
    code: 'transfer_payment_pending',
  });

/** Ce que l'acheteur et le vendeur voient d'une vente (jamais le numéro complet de l'autre partie). */
const TRANSFER_SELECT = {
  id: true,
  status: true,
  feeFcfa: true,
  at: true,
  expiresAt: true,
  completedAt: true,
  closedAt: true,
  fromUserId: true,
  toUserId: true,
  fromFarmId: true,
  toFarmId: true,
  animal: { select: { id: true, name: true, species: true, breed: true, sex: true, birthDate: true, farmId: true } },
  fromUser: { select: { fullName: true, phone: true } },
  toUser: { select: { fullName: true, phone: true } },
  fromFarm: { select: { name: true, region: true } },
} as const;

/**
 * Changement de propriétaire d'une bête (RG‑13, lot 11 — décisions du 07/12/2026) :
 * le vendeur propose la vente au numéro de l'acheteur ; l'acheteur accepte en payant des frais fixes
 * (Wave / Orange Money) ; au paiement, la bête, son passeport et son collier changent de ferme.
 * Le prix de la bête se règle hors plateforme (aucun séquestre).
 */
@Injectable()
export class TransfersService implements OnModuleInit {
  private readonly log = new Logger('Transferts');
  private readonly buyLink: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly billing: BillingService,
    private readonly fleet: FleetService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
    private readonly settings: SettingsService,
    config: ConfigService<Env, true>,
  ) {
    this.buyLink = `${config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/$/, '')}/eleveur/achats`;
  }

  onModuleInit() {
    this.billing.setTransferHandler((id, paymentId, now) => this.complete(id, paymentId, now));
  }

  // ───────────── vendeur ─────────────

  /** Le propriétaire propose la vente d'une bête à un éleveur inscrit (numéro de téléphone). */
  async propose(user: AuthUser, animalId: string, buyerPhoneInput: string, now = new Date()) {
    const animal = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: { id: true, name: true, lifeStatus: true, farmId: true, farm: { select: { ownerId: true } } },
    });
    if (!animal || !(await this.access.canAccessFarm(user, animal.farmId))) throw ANIMAL_NOT_FOUND();
    if (animal.farm.ownerId !== user.id) {
      // Un membre ou l'équipe voit la bête mais ne peut pas la vendre : seul le propriétaire vend.
      throw new ForbiddenException({ message: 'Seul le propriétaire peut vendre cette bête.', code: 'forbidden' });
    }
    if (animal.lifeStatus !== 'active') {
      throw new ConflictException({
        message: 'Seule une bête présente au troupeau peut être vendue (pas volée, vendue ou morte).',
        code: 'animal_not_active',
      });
    }
    const phone = normalizeSenegalPhone(buyerPhoneInput);
    if (!phone || !isSenegalMobile(phone)) {
      throw new BadRequestException({ message: 'Numéro de mobile invalide.', code: 'invalid_phone' });
    }
    const buyer = await this.prisma.user.findFirst({
      where: { phone, status: 'active', role: 'breeder_owner' },
      select: { id: true, fullName: true, _count: { select: { farmsOwned: true } } },
    });
    if (!buyer || buyer._count.farmsOwned === 0) {
      throw new NotFoundException({
        message: 'Aucun éleveur Xellou Sam avec ce numéro. L’acheteur doit d’abord être inscrit.',
        code: 'buyer_not_found',
      });
    }
    if (buyer.id === user.id) {
      throw new BadRequestException({ message: 'Vous ne pouvez pas vous vendre une bête.', code: 'buyer_is_seller' });
    }
    await this.expireStale(now, { animalId });
    const open = await this.prisma.ownershipTransfer.findFirst({
      where: { animalId, status: 'pending' },
      select: { id: true },
    });
    if (open) {
      throw new ConflictException({
        message: 'Une vente est déjà en cours pour cette bête : annulez‑la d’abord.',
        code: 'transfer_already_pending',
      });
    }
    const { transferFeeFcfa } = await this.settings.get();
    const seller = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { fullName: true } });
    const t = await this.prisma.ownershipTransfer.create({
      data: {
        animalId,
        fromUserId: user.id,
        toUserId: buyer.id,
        fromFarmId: animal.farmId,
        status: 'pending',
        feeFcfa: transferFeeFcfa,
        at: now,
        expiresAt: new Date(now.getTime() + TRANSFER_RULES.expiresAfterDays * DAY),
      },
      select: { id: true },
    });
    await this.audit(user.id, 'transfer.proposed', t.id, { animalId, toUserId: buyer.id, feeFcfa: transferFeeFcfa });
    await this.notifications
      .toUser(
        buyer.id,
        'transfer.offer',
        { kind: 'transfer', event: 'offer', transferId: t.id, animalName: animal.name, sellerName: seller.fullName, feeFcfa: transferFeeFcfa },
        transferOfferSmsText(animal.name, seller.fullName, transferFeeFcfa, `${this.buyLink}/${t.id}`),
      )
      .catch((e: unknown) => this.log.error(e));
    await this.publish(t.id);
    return this.view(user, t.id);
  }

  /** Vente en cours d'une bête (vue du vendeur, dans le passeport). */
  async pendingForAnimal(animalId: string, now = new Date()) {
    await this.expireStale(now, { animalId });
    const t = await this.prisma.ownershipTransfer.findFirst({
      where: { animalId, status: 'pending' },
      select: TRANSFER_SELECT,
    });
    return t ? this.out(t, 'seller') : null;
  }

  async cancel(user: AuthUser, id: string, now = new Date()) {
    const t = await this.load(id, now);
    if (t.fromUserId !== user.id) throw NOT_FOUND();
    await this.close(t, 'cancelled', user.id, now);
    return this.view(user, id);
  }

  // ───────────── acheteur ─────────────

  /** Achats proposés à l'éleveur connecté (en attente d'abord), et ses ventes récentes. */
  async mine(user: AuthUser, now = new Date()) {
    await this.expireStale(now, { OR: [{ toUserId: user.id }, { fromUserId: user.id }] });
    const rows = await this.prisma.ownershipTransfer.findMany({
      where: {
        OR: [{ toUserId: user.id }, { fromUserId: user.id }],
        status: { not: 'completed' },
        // Les ventes du passé (transferts déjà inscrits sans ferme) restent visibles dans le passeport.
        fromFarmId: { not: null },
        at: { gte: new Date(now.getTime() - 30 * DAY) },
      },
      orderBy: { at: 'desc' },
      take: 20,
      select: TRANSFER_SELECT,
    });
    const completed = await this.prisma.ownershipTransfer.findMany({
      where: { OR: [{ toUserId: user.id }, { fromUserId: user.id }], status: 'completed', fromFarmId: { not: null } },
      orderBy: { completedAt: 'desc' },
      take: 10,
      select: TRANSFER_SELECT,
    });
    const all = [...rows, ...completed].map((t) => this.out(t, t.toUserId === user.id ? 'buyer' : 'seller'));
    return {
      incoming: all.filter((t) => t.role === 'buyer' && t.status === 'pending'),
      history: all
        .filter((t) => !(t.role === 'buyer' && t.status === 'pending'))
        .sort((a, b) => (b.closedAt ?? b.at).getTime() - (a.closedAt ?? a.at).getTime()),
    };
  }

  /** Une vente, vue par le vendeur ou l'acheteur (ou l'équipe). */
  async view(user: AuthUser, id: string, now = new Date()) {
    await this.expireStale(now, { id });
    const t = await this.prisma.ownershipTransfer.findUnique({ where: { id }, select: TRANSFER_SELECT });
    if (!t) throw NOT_FOUND();
    const role = t.toUserId === user.id ? 'buyer' : t.fromUserId === user.id ? 'seller' : null;
    const staff = !user.role.startsWith('breeder');
    if (!role && !staff) throw NOT_FOUND();
    const buyerFarms =
      role === 'buyer'
        ? await this.prisma.farm.findMany({
            where: { ownerId: user.id },
            orderBy: { createdAt: 'asc' },
            select: { id: true, name: true },
          })
        : [];
    const pendingPayment =
      t.status === 'pending' ? await this.billing.hasPendingTransferPayment(t.id, now) : false;
    return { ...this.out(t, role ?? 'staff'), buyerFarms, pendingPayment, sandbox: this.billing.sandbox };
  }

  async decline(user: AuthUser, id: string, now = new Date()) {
    const t = await this.load(id, now);
    if (t.toUserId !== user.id) throw NOT_FOUND();
    await this.close(t, 'declined', user.id, now);
    return this.view(user, id);
  }

  /** L'acheteur accepte : demande de paiement des frais sur son téléphone (Wave / Orange Money). */
  async checkout(user: AuthUser, id: string, provider: MobileMoney, farmId: string | undefined, idempotencyKey?: string, now = new Date()) {
    const t = await this.load(id, now);
    if (t.toUserId !== user.id) throw NOT_FOUND();
    const farms = await this.prisma.farm.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const target = farmId ?? farms[0]?.id;
    if (!target || !farms.some((f) => f.id === target)) {
      throw new BadRequestException({ message: 'Choisissez une de vos exploitations.', code: 'invalid_farm' });
    }
    if (target === t.fromFarmId) {
      throw new BadRequestException({ message: 'La bête est déjà dans cette exploitation.', code: 'same_farm' });
    }
    // La ferme d'arrivée est retenue dès la demande de paiement (le collier la rejoindra au paiement).
    await this.prisma.ownershipTransfer.update({ where: { id }, data: { toFarmId: target } });
    return this.billing.transferCheckout(
      user,
      { transferId: id, farmId: target, amountFcfa: t.feeFcfa ?? TRANSFER_RULES.defaultFeeFcfa },
      provider,
      idempotencyKey,
      now,
    );
  }

  // ───────────── changement de propriétaire (au paiement) ─────────────

  /**
   * Frais payés : la bête change de ferme, ses alertes ouvertes sont closes (l'ancien propriétaire
   * n'a plus à les suivre), le collier reçoit les zones de la nouvelle ferme. Idempotent.
   */
  async complete(id: string, paymentId: string, now = new Date()) {
    const t = await this.prisma.ownershipTransfer.findUnique({ where: { id }, select: TRANSFER_SELECT });
    if (!t) throw NOT_FOUND();
    if (t.status === 'completed') return;
    const toFarmId = t.toFarmId;
    if (!toFarmId) {
      this.log.error(`Transfert ${id} payé sans ferme d’arrivée (paiement ${paymentId})`);
      return;
    }
    // Un paiement validé juste après l'échéance reste honoré (la demande a été faite à temps).
    const done = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.ownershipTransfer.updateMany({
        where: { id, status: { in: ['pending', 'expired'] } },
        data: { status: 'completed', completedAt: now, closedAt: now, paymentId },
      });
      if (claimed.count !== 1) {
        // Vente annulée (vol déclaré, annulation) pendant la validation : à rembourser par l'équipe finance.
        this.log.error(`Transfert ${id} payé (paiement ${paymentId}) mais plus ouvert : remboursement à faire`);
        return false;
      }
      const moved = await tx.animal.updateMany({
        where: { id: t.animal.id, farmId: t.fromFarmId ?? undefined },
        data: { farmId: toFarmId },
      });
      if (moved.count !== 1) throw new Error(`Bête ${t.animal.id} déjà sortie de la ferme ${t.fromFarmId}`);
      const open = await tx.alert.findMany({
        where: { animalId: t.animal.id, status: { in: ['new', 'in_progress'] } },
        select: { id: true },
      });
      if (open.length) {
        await tx.alert.updateMany({ where: { id: { in: open.map((a) => a.id) } }, data: { status: 'resolved', resolvedAt: now } });
        await tx.alertEvent.createMany({
          data: open.map((a) => ({ alertId: a.id, kind: 'transferred', note: 'Bête vendue : alerte close au changement de propriétaire.', at: now })),
        });
      }
      // Autres ventes proposées pour la même bête (impossible en principe) : closes.
      await tx.ownershipTransfer.updateMany({
        where: { animalId: t.animal.id, status: 'pending', id: { not: id } },
        data: { status: 'cancelled', closedAt: now },
      });
      await tx.auditLog.create({
        data: {
          actorId: t.toUserId,
          action: 'animal.transferred',
          entity: 'animal',
          entityId: t.animal.id,
          data: { transferId: id, paymentId, fromFarmId: t.fromFarmId, toFarmId, closedAlerts: open.length },
        },
      });
      return true;
    }).catch((e: unknown) => {
      this.log.error(e);
      return false;
    });
    if (!done) return;
    this.log.log(`Bête ${t.animal.id} : ferme ${t.fromFarmId} → ${toFarmId}`);
    const device = await this.prisma.deviceAssignment.findFirst({
      where: { animalId: t.animal.id, endedAt: null },
      select: { deviceId: true },
    });
    if (device) await this.fleet.queue([device.deviceId], 'sync_zones', null);
    for (const [userId, role] of [[t.toUserId, 'buyer'], [t.fromUserId, 'seller']] as const) {
      await this.notifications
        .toUser(
          userId,
          `transfer.completed`,
          { kind: 'transfer', event: 'completed', role, transferId: id, animalId: t.animal.id, animalName: t.animal.name },
          transferDoneSmsText(t.animal.name, role, now),
        )
        .catch((e: unknown) => this.log.error(e));
    }
    await this.publish(id);
    await this.realtime.publish('herd', [rooms.farm(toFarmId), ...(t.fromFarmId ? [rooms.farm(t.fromFarmId)] : [])], {
      animalId: t.animal.id,
    }).catch(() => undefined);
  }

  // ───────────── outils ─────────────

  /** Les ventes non payées à temps passent « expirées » (lu à la demande, aucune tâche planifiée). */
  private async expireStale(now: Date, where: object) {
    await this.prisma.ownershipTransfer.updateMany({
      where: { ...where, status: 'pending', expiresAt: { lt: now } },
      data: { status: 'expired', closedAt: now },
    });
  }

  private async load(id: string, now: Date) {
    await this.expireStale(now, { id });
    const t = await this.prisma.ownershipTransfer.findUnique({ where: { id }, select: TRANSFER_SELECT });
    if (!t) throw NOT_FOUND();
    if (t.status !== 'pending') throw NOT_PENDING();
    return t;
  }

  private async close(
    t: { id: string; animal: { id: string; name: string }; fromUserId: string; toUserId: string },
    status: 'cancelled' | 'declined',
    actorId: string,
    now: Date,
  ) {
    if (await this.billing.hasPendingTransferPayment(t.id, now)) throw PAYING();
    const r = await this.prisma.ownershipTransfer.updateMany({
      where: { id: t.id, status: 'pending' },
      data: { status, closedAt: now },
    });
    if (r.count !== 1) throw NOT_PENDING();
    await this.audit(actorId, `transfer.${status}`, t.id, { animalId: t.animal.id });
    const other = status === 'cancelled' ? t.toUserId : t.fromUserId;
    await this.notifications
      .toUser(other, `transfer.${status}`, { kind: 'transfer', event: status, transferId: t.id, animalName: t.animal.name }, null)
      .catch((e: unknown) => this.log.error(e));
    await this.publish(t.id);
  }

  private out(
    t: {
      id: string;
      status: string;
      feeFcfa: number | null;
      at: Date;
      expiresAt: Date | null;
      completedAt: Date | null;
      closedAt: Date | null;
      toFarmId: string | null;
      animal: { id: string; name: string; species: string; breed: string; sex: string; birthDate: Date | null };
      fromUser: { fullName: string; phone: string | null };
      toUser: { fullName: string; phone: string | null };
      fromFarm: { name: string; region: string } | null;
    },
    role: 'buyer' | 'seller' | 'staff',
  ) {
    return {
      id: t.id,
      role,
      status: t.status as 'pending' | 'completed' | 'cancelled' | 'declined' | 'expired',
      feeFcfa: t.feeFcfa ?? TRANSFER_RULES.defaultFeeFcfa,
      at: t.at,
      expiresAt: t.expiresAt,
      completedAt: t.completedAt,
      closedAt: t.closedAt,
      toFarmId: t.toFarmId,
      animal: {
        id: t.animal.id,
        name: t.animal.name,
        species: t.animal.species,
        breed: t.animal.breed,
        sex: t.animal.sex,
        birthDate: t.animal.birthDate,
      },
      seller: { fullName: t.fromUser.fullName, region: t.fromFarm?.region ?? null },
      // Le vendeur voit le numéro masqué de l'acheteur (vérifier qu'il ne s'est pas trompé de numéro).
      buyer: {
        fullName: t.toUser.fullName,
        phone: t.toUser.phone ? (role === 'buyer' || role === 'staff' ? t.toUser.phone : maskSenegalPhone(t.toUser.phone)) : null,
      },
    };
  }

  private async publish(transferId: string) {
    const t = await this.prisma.ownershipTransfer.findUnique({
      where: { id: transferId },
      select: { status: true, fromUserId: true, toUserId: true, animalId: true },
    });
    if (!t) return;
    await this.realtime
      .publish('transfer', [rooms.user(t.fromUserId), rooms.user(t.toUserId), rooms.staff], {
        transferId,
        animalId: t.animalId,
        status: t.status,
      })
      .catch(() => undefined);
  }

  private async audit(actorId: string, action: string, transferId: string, data: object) {
    await this.prisma.auditLog.create({
      data: { actorId, action, entity: 'transfer', entityId: transferId, data },
    });
  }
}
