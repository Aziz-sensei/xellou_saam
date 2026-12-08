import { Injectable } from '@nestjs/common';
import {
  ALERT_SEVERITIES,
  ALERT_TYPES,
  bucketIndex,
  DEVICE_STATES,
  median,
  reportBuckets,
  toCsv,
  type ReportPeriod,
} from '@xellou/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { BillingService } from '../billing/billing.service.js';
import { deviceOut, LIST_SELECT } from '../fleet/fleet.service.js';

const MIN = 60_000;
/** Lignes détaillées renvoyées à l'écran ; l'export CSV les contient toutes. */
const SCREEN_ROWS = 100;

const periodOf = (period: ReportPeriod, now: Date) => {
  const buckets = reportBuckets(period, now);
  return { buckets, from: buckets[0]!.start, to: buckets.at(-1)!.end };
};

/**
 * Rapports (écran A9) : finance, santé du cheptel, équipements. Calculés à la demande sur la
 * période choisie ; chaque rapport a son export CSV (mêmes données, toutes les lignes).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly billing: BillingService,
  ) {}

  // ───────────── Finance ─────────────

  private async paymentRows(from: Date, to: Date) {
    return this.prisma.payment.findMany({
      where: {
        OR: [
          { createdAt: { gte: from, lt: to } },
          { confirmedAt: { gte: from, lt: to } },
          { refundedAt: { gte: from, lt: to } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        provider: true,
        amountFcfa: true,
        status: true,
        externalRef: true,
        days: true,
        failureReason: true,
        createdAt: true,
        confirmedAt: true,
        refundedAt: true,
        transferId: true,
        farm: { select: { id: true, name: true, owner: { select: { fullName: true, phone: true } } } },
      },
    });
  }

  async finance(period: ReportPeriod, now = new Date()) {
    const { buckets, from, to } = periodOf(period, now);
    const [rows, subs] = await Promise.all([this.paymentRows(from, to), this.billing.list({}, now)]);
    const inPeriod = (d: Date | null) => !!d && d >= from && d < to;

    const series = buckets.map((b) => ({ key: b.key, wave: 0, orange_money: 0, refunded: 0 }));
    const byProvider = { wave: { count: 0, fcfa: 0 }, orange_money: { count: 0, fcfa: 0 } };
    let collected = 0;
    let transferFees = 0;
    let refunded = 0;
    let confirmedCount = 0;
    let failedCount = 0;
    let pendingCount = 0;
    let started = 0;
    for (const p of rows) {
      // Un paiement remboursé a d'abord été encaissé : il compte dans l'encaissé de sa date de confirmation.
      if (inPeriod(p.confirmedAt) && (p.status === 'confirmed' || p.status === 'refunded')) {
        collected += p.amountFcfa;
        if (p.transferId) transferFees += p.amountFcfa;
        confirmedCount++;
        byProvider[p.provider].count++;
        byProvider[p.provider].fcfa += p.amountFcfa;
        const i = bucketIndex(buckets, p.confirmedAt!);
        if (i >= 0) series[i]![p.provider] += p.amountFcfa;
      }
      if (inPeriod(p.refundedAt)) {
        refunded += p.amountFcfa;
        const i = bucketIndex(buckets, p.refundedAt!);
        if (i >= 0) series[i]!.refunded += p.amountFcfa;
      }
      if (inPeriod(p.createdAt)) {
        started++;
        if (p.status === 'failed') failedCount++;
        if (p.status === 'pending') pendingCount++;
      }
    }
    return {
      period,
      from,
      to,
      kpis: {
        collectedFcfa: collected,
        refundedFcfa: refunded,
        netFcfa: collected - refunded,
        /** Dont frais de transfert de propriété (RG‑13), le reste étant des abonnements. */
        transferFeesFcfa: transferFees,
        confirmedCount,
        failedCount,
        pendingCount,
        /** Part des paiements lancés dans la période qui ont abouti (remboursés compris). */
        successRatePct: started ? Math.round(((started - failedCount - pendingCount) / started) * 100) : null,
        mrrFcfa: subs.mrrFcfa,
        subscriptions: subs.counts,
      },
      byProvider,
      series,
      payments: rows.slice(0, SCREEN_ROWS).map(paymentOut),
      totalPayments: rows.length,
    };
  }

  async financeCsv(period: ReportPeriod, now = new Date()) {
    const { from, to } = periodOf(period, now);
    const rows = (await this.paymentRows(from, to)).map(paymentOut);
    return toCsv(
      ['Date', 'Ferme', 'Éleveur', 'Téléphone', 'Objet', 'Moyen', 'Montant (FCFA)', 'Jours', 'Statut', 'Confirmé le', 'Remboursé le', 'Motif d’échec', 'Référence'],
      rows.map((p) => [
        p.createdAt, p.farmName, p.ownerName, p.ownerPhone, p.transferId ? 'Frais de transfert' : 'Abonnement',
        PROVIDER_LABEL[p.provider], p.amountFcfa,
        p.days, PAYMENT_STATUS_LABEL[p.status], p.confirmedAt, p.refundedAt, p.failureReason, p.externalRef,
      ]),
    );
  }

  // ───────────── Santé du cheptel ─────────────

  private alertRows(from: Date, to: Date) {
    return this.prisma.alert.findMany({
      where: { raisedAt: { gte: from, lt: to } },
      orderBy: { raisedAt: 'desc' },
      select: {
        id: true,
        type: true,
        severity: true,
        status: true,
        raisedAt: true,
        resolvedAt: true,
        animal: { select: { name: true } },
        farm: { select: { name: true, region: true } },
      },
    });
  }

  async health(period: ReportPeriod, now = new Date()) {
    const { buckets, from, to } = periodOf(period, now);
    const [alerts, stolen, overdueCare, herd] = await Promise.all([
      this.alertRows(from, to),
      // Vols déclarés dans la période (journal d'audit : la date de déclaration fait foi).
      this.prisma.auditLog.count({ where: { action: 'animal.declared_stolen', at: { gte: from, lt: to } } }),
      this.prisma.healthRecord.count({
        where: { doneAt: null, dueAt: { lt: now }, animal: { lifeStatus: 'active' } },
      }),
      this.prisma.animal.count({ where: { lifeStatus: 'active' } }),
    ]);

    const byType = Object.fromEntries(ALERT_TYPES.map((t) => [t, 0])) as Record<string, number>;
    const bySeverity = Object.fromEntries(ALERT_SEVERITIES.map((s) => [s, 0])) as Record<string, number>;
    const series = buckets.map((b) => ({ key: b.key, critical: 0, high: 0, medium: 0, info: 0 }));
    const resolveMin: Record<string, number[]> = { all: [], critical: [], high: [], medium: [], info: [] };
    let open = 0;
    let falseAlarms = 0;
    let closed = 0;
    for (const a of alerts) {
      byType[a.type]!++;
      bySeverity[a.severity]!++;
      const i = bucketIndex(buckets, a.raisedAt);
      if (i >= 0) series[i]![a.severity]++;
      if (a.status === 'new' || a.status === 'in_progress') open++;
      else {
        closed++;
        if (a.status === 'false_alarm') falseAlarms++;
        if (a.resolvedAt) {
          const m = (a.resolvedAt.getTime() - a.raisedAt.getTime()) / MIN;
          resolveMin.all!.push(m);
          resolveMin[a.severity]!.push(m);
        }
      }
    }
    const med = (k: string) => {
      const v = median(resolveMin[k]!);
      return v === null ? null : Math.round(v);
    };
    return {
      period,
      from,
      to,
      kpis: {
        alerts: alerts.length,
        open,
        critical: bySeverity.critical ?? 0,
        medianResolutionMin: med('all'),
        falseAlarmPct: closed ? Math.round((falseAlarms / closed) * 100) : null,
        stolen,
        overdueCare,
        herd,
      },
      byType,
      bySeverity,
      resolutionMinBySeverity: Object.fromEntries(ALERT_SEVERITIES.map((s) => [s, med(s)])),
      series,
      alerts: alerts.slice(0, SCREEN_ROWS).map(alertOut),
      totalAlerts: alerts.length,
    };
  }

  async healthCsv(period: ReportPeriod, now = new Date()) {
    const { from, to } = periodOf(period, now);
    const rows = (await this.alertRows(from, to)).map(alertOut);
    return toCsv(
      ['Levée le', 'Type', 'Gravité', 'Statut', 'Bête', 'Ferme', 'Région', 'Close le', 'Délai (min)'],
      rows.map((a) => [a.raisedAt, a.type, a.severity, a.status, a.animalName, a.farmName, a.region, a.resolvedAt, a.resolutionMin]),
    );
  }

  // ───────────── Équipements ─────────────

  private async deviceRows(now: Date) {
    const { lowBatteryPct } = await this.settings.get();
    const rows = await this.prisma.device.findMany({ select: LIST_SELECT, orderBy: { serial: 'asc' } });
    return rows.map((d) => deviceOut(d, now, lowBatteryPct));
  }

  async equipment(period: ReportPeriod, now = new Date()) {
    const { from, to } = periodOf(period, now);
    const [devices, commands, { lowBatteryPct }] = await Promise.all([
      this.deviceRows(now),
      this.prisma.deviceCommand.groupBy({
        by: ['type', 'status'],
        where: { createdAt: { gte: from, lt: to } },
        _count: { _all: true },
      }),
      this.settings.get(),
    ]);
    const byState = Object.fromEntries(DEVICE_STATES.map((s) => [s, 0])) as Record<string, number>;
    const issues: Record<string, number> = {
      strap_cut: 0, clasp_forced: 0, offline: 0, never_seen: 0, low_battery: 0, sim_suspended: 0,
    };
    let online = 0;
    let assigned = 0;
    let batterySum = 0;
    let batteryN = 0;
    for (const d of devices) {
      byState[d.state]!++;
      if (d.state !== 'active') continue;
      if (d.online) online++;
      if (d.animal) assigned++;
      if (d.batteryPct !== null) {
        batterySum += d.batteryPct;
        batteryN++;
      }
      for (const i of d.issues) issues[i] = (issues[i] ?? 0) + 1;
    }
    const cmd: Record<string, { total: number; acknowledged: number }> = {};
    for (const c of commands) {
      const e = (cmd[c.type] ??= { total: 0, acknowledged: 0 });
      e.total += c._count._all;
      if (c.status === 'acknowledged') e.acknowledged += c._count._all;
    }
    const cmdTotal = Object.values(cmd).reduce((s, c) => s + c.total, 0);
    const cmdAck = Object.values(cmd).reduce((s, c) => s + c.acknowledged, 0);
    const active = byState.active ?? 0;
    return {
      period,
      from,
      to,
      kpis: {
        devices: devices.length,
        active,
        online,
        onlinePct: active ? Math.round((online / active) * 100) : null,
        assigned,
        avgBatteryPct: batteryN ? Math.round(batterySum / batteryN) : null,
        lowBatteryPct,
        commandAckPct: cmdTotal ? Math.round((cmdAck / cmdTotal) * 100) : null,
      },
      byState,
      issues,
      commands: cmd,
      // À l'écran : d'abord les colliers qui ont un souci.
      devices: [...devices]
        .sort((a, b) => b.issues.length - a.issues.length || a.serial.localeCompare(b.serial))
        .slice(0, SCREEN_ROWS)
        .map(deviceRowOut),
      totalDevices: devices.length,
    };
  }

  async equipmentCsv(now = new Date()) {
    const rows = (await this.deviceRows(now)).map(deviceRowOut);
    return toCsv(
      ['Collier', 'État', 'En ligne', 'Batterie (%)', 'Dernier signal', 'SIM active', 'Micrologiciel', 'Bête', 'Ferme', 'Éleveur', 'Problèmes'],
      rows.map((d) => [
        d.serial, d.state, d.state === 'active' ? d.online : null, d.batteryPct, d.lastSeenAt, d.simActive,
        d.firmware, d.animalName, d.farmName, d.ownerName, d.issues.join(', '),
      ]),
    );
  }
}

const PROVIDER_LABEL = { wave: 'Wave', orange_money: 'Orange Money' } as const;
const PAYMENT_STATUS_LABEL = {
  pending: 'En attente',
  confirmed: 'Confirmé',
  failed: 'Échoué',
  refunded: 'Remboursé',
} as const;

function paymentOut(p: Awaited<ReturnType<ReportsService['paymentRows']>>[number]) {
  const { farm, ...rest } = p;
  return {
    ...rest,
    farmId: farm?.id ?? null,
    farmName: farm?.name ?? null,
    ownerName: farm?.owner.fullName ?? null,
    ownerPhone: farm?.owner.phone ?? null,
  };
}

function alertOut(a: Awaited<ReturnType<ReportsService['alertRows']>>[number]) {
  return {
    id: a.id,
    type: a.type,
    severity: a.severity,
    status: a.status,
    raisedAt: a.raisedAt,
    resolvedAt: a.resolvedAt,
    resolutionMin: a.resolvedAt ? Math.round((a.resolvedAt.getTime() - a.raisedAt.getTime()) / MIN) : null,
    animalName: a.animal?.name ?? null,
    farmName: a.farm.name,
    region: a.farm.region,
  };
}

function deviceRowOut(d: ReturnType<typeof deviceOut>) {
  return {
    id: d.id,
    serial: d.serial,
    state: d.state,
    online: d.online,
    batteryPct: d.batteryPct,
    lastSeenAt: d.lastSeenAt,
    simActive: d.simActive,
    firmware: d.firmware,
    issues: d.issues,
    animalName: d.animal?.name ?? null,
    farmName: d.animal?.farmName ?? null,
    ownerName: d.animal?.ownerName ?? null,
  };
}
