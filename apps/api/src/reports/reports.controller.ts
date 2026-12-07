import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { REPORT_PERIODS } from '@xellou/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { Roles } from '../auth/decorators.js';
import { ReportsService } from './reports.service.js';

/** Montants : direction, finance, support (comme les abonnements). */
const FINANCE_READERS = ['super_admin', 'finance', 'support'] as const;
const ALL_STAFF = ['super_admin', 'support', 'finance', 'iot_technician'] as const;

const PeriodQuery = z.object({ period: z.enum(REPORT_PERIODS).default('30d') });
type PeriodQuery = z.infer<typeof PeriodQuery>;

function sendCsv(res: Response, name: string, period: string, csv: string) {
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="xellou-${name}-${period}-${day}.csv"`);
  return csv;
}

@ApiTags('Rapports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('finance')
  @Roles(...FINANCE_READERS)
  @ApiOperation({ summary: 'Rapport financier : encaissé, remboursé, échecs, revenu mensuel, par moyen de paiement' })
  finance(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery) {
    return this.reports.finance(q.period);
  }

  @Get('finance.csv')
  @Roles(...FINANCE_READERS)
  @ApiOperation({ summary: 'Export CSV des paiements de la période' })
  async financeCsv(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'finance', q.period, await this.reports.financeCsv(q.period));
  }

  @Get('health')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Rapport santé du cheptel : alertes par type et gravité, délais de traitement, vols, soins en retard' })
  health(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery) {
    return this.reports.health(q.period);
  }

  @Get('health.csv')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Export CSV des alertes de la période' })
  async healthCsv(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'sante', q.period, await this.reports.healthCsv(q.period));
  }

  @Get('equipment')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Rapport équipements : colliers par état, en ligne, batteries, SIM, commandes confirmées' })
  equipment(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery) {
    return this.reports.equipment(q.period);
  }

  @Get('equipment.csv')
  @Roles(...ALL_STAFF)
  @ApiOperation({ summary: 'Export CSV de tous les colliers (état du jour)' })
  async equipmentCsv(@Query(new ZodPipe(PeriodQuery)) q: PeriodQuery, @Res({ passthrough: true }) res: Response) {
    return sendCsv(res, 'equipements', q.period, await this.reports.equipmentCsv());
  }
}
