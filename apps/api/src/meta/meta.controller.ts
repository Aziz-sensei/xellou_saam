import { Controller, Get } from '@nestjs/common';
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
  /** Expose les règles du cahier des charges, issues du même code que le Web (@xellou/shared). */
  @Get('rules')
  @ApiOperation({ summary: 'Règles métier en vigueur (seuils, paliers, impayés, langues)' })
  rules() {
    return {
      health: HEALTH_THRESHOLDS,
      pricingTiers: PRICING_TIERS,
      billing: BILLING_RULES,
      alertSeverityByType: ALERT_SEVERITY_BY_TYPE,
      languages: LANGUAGES,
    };
  }
}
