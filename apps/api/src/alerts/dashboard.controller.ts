import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HERD_RULES } from '@xellou/shared';
import { SettingsService } from '../settings/settings.service.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AlertsService } from './alerts.service.js';

const ALL_STAFF = ['super_admin', 'support', 'finance', 'iot_technician'] as const;

/** Tableau de bord de l'équipe (A1) : urgences à traiter, indicateurs, tendances. */
@ApiTags('Tableau de bord')
@ApiBearerAuth()
@Controller('admin/dashboard')
export class DashboardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly settings: SettingsService,
  ) {}

  @Get()
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Indicateurs de la plateforme et urgences à traiter maintenant' })
  async get(@CurrentUser() user: AuthUser) {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const offlineCutoff = new Date(now.getTime() - HERD_RULES.collarOfflineAfterMin * 60_000);
    const { lowBatteryPct } = await this.settings.get();

    const [
      urgent,
      counts,
      breeders,
      breedersNew,
      farms,
      animals,
      tracked,
      devices,
      online,
      lowBattery,
      tamper,
      regions,
      subscriptions,
      revenue,
      revenuePrev,
      equipped,
    ] = await Promise.all([
      this.alerts.list(user, { status: 'open', limit: 5, offset: 0 }),
      this.alerts.counts(user),
      this.prisma.user.count({ where: { role: 'breeder_owner' } }),
      this.prisma.user.count({ where: { role: 'breeder_owner', createdAt: { gte: monthStart } } }),
      this.prisma.farm.count(),
      this.prisma.animal.count({ where: { lifeStatus: { in: ['active', 'stolen'] } } }),
      this.prisma.animal.count({
        where: { lifeStatus: { in: ['active', 'stolen'] }, assignments: { some: { endedAt: null } } },
      }),
      this.prisma.device.count({ where: { state: 'active', assignments: { some: { endedAt: null } } } }),
      this.prisma.device.count({
        where: { state: 'active', assignments: { some: { endedAt: null } }, lastSeenAt: { gte: offlineCutoff } },
      }),
      this.prisma.device.count({
        where: {
          state: 'active',
          assignments: { some: { endedAt: null } },
          batteryPct: { lt: lowBatteryPct },
        },
      }),
      this.prisma.alert.count({
        where: { type: { in: ['strap_cut', 'clasp_forced'] }, status: { in: ['new', 'in_progress'] } },
      }),
      this.prisma.$queryRaw<{ region: string; animals: number }[]>`
        SELECT f.region, COUNT(a.id)::int AS animals
        FROM farms f JOIN animals a ON a.farm_id = f.id AND a.life_status IN ('active', 'stolen')
        GROUP BY f.region ORDER BY animals DESC, f.region`,
      this.prisma.subscription.groupBy({ by: ['state'], _count: { _all: true } }),
      this.prisma.payment.aggregate({
        where: { status: 'confirmed', confirmedAt: { gte: monthStart } },
        _sum: { amountFcfa: true },
      }),
      this.prisma.payment.aggregate({
        where: { status: 'confirmed', confirmedAt: { gte: prevMonthStart, lt: monthStart } },
        _sum: { amountFcfa: true },
      }),
      // Bêtes équipées d'un collier à la fin de chacun des 12 derniers mois.
      this.prisma.$queryRaw<{ month: Date; animals: number }[]>`
        SELECT m.month, COUNT(DISTINCT da.animal_id)::int AS animals
        FROM generate_series(
          date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month'
        ) AS m(month)
        LEFT JOIN device_assignments da
          ON da.started_at < LEAST(m.month + interval '1 month', now())
         AND (da.ended_at IS NULL OR da.ended_at >= LEAST(m.month + interval '1 month', now()))
        GROUP BY m.month ORDER BY m.month`,
    ]);

    const subs = { active: 0, overdue: 0, degraded: 0, suspended: 0 };
    for (const s of subscriptions) subs[s.state] = s._count._all;

    return {
      urgent: urgent.items.filter((a) => a.severity === 'critical' || a.severity === 'high').slice(0, 4),
      alerts: counts,
      breeders: { total: breeders, newThisMonth: breedersNew },
      farms,
      animals: { total: animals, tracked },
      collars: {
        worn: devices,
        online,
        offline: devices - online,
        lowBattery,
        tamper,
        goodBattery: devices - lowBattery,
      },
      regions,
      subscriptions: subs,
      revenue: {
        monthFcfa: revenue._sum.amountFcfa ?? 0,
        prevMonthFcfa: revenuePrev._sum.amountFcfa ?? 0,
      },
      equipped: equipped.map((e) => ({ month: e.month.toISOString().slice(0, 7), animals: e.animals })),
    };
  }
}
