import { Controller, Get } from '@nestjs/common';
import { SettingsService } from '../settings/settings.service.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators.js';
import {
  ALERT_SEVERITY_BY_TYPE,
  BILLING_RULES,
  HEALTH_THRESHOLDS,
  LANGUAGES,
  PRICING_TIERS,
} from '@xellou/shared';

@Public()
@ApiTags('Système')
@Controller('meta')
export class MetaController {
  constructor(private readonly settings: SettingsService) {}

  /** Expose les règles du cahier des charges, issues du même code que le Web (@xellou/shared). */
  @Get('rules')
  @ApiOperation({ summary: 'Règles métier en vigueur (seuils, paliers, impayés, langues)' })
  async rules() {
    const s = await this.settings.get();
    return {
      health: {
        ...HEALTH_THRESHOLDS,
        feverTempC: s.feverTempC,
        feverMinDurationMin: s.feverMinDurationMin,
        ruminationDropPct: s.ruminationDropPct,
        lowBatteryPct: s.lowBatteryPct,
      },
      pricingTiers: PRICING_TIERS,
      billing: {
        ...BILLING_RULES,
        degradedAfterDaysPastDue: s.degradedAfterDaysPastDue,
        suspendedAfterDaysPastDue: s.suspendedAfterDaysPastDue,
        reminderDaysLeft: s.reminderDaysLeft,
      },
      alertSeverityByType: ALERT_SEVERITY_BY_TYPE,
      languages: LANGUAGES,
    };
  }
}
