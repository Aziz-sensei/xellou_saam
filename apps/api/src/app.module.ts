import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { MetaController } from './meta/meta.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { AccessModule } from './access/access.module.js';
import { FarmsController } from './farms/farms.controller.js';
import { UsersController } from './users/users.controller.js';
import { AnimalsController } from './animals/animals.controller.js';
import { AnimalsService } from './animals/animals.service.js';
import { BreedersController } from './breeders/breeders.controller.js';
import { BreedersService } from './breeders/breeders.service.js';
import { StorageService } from './storage/storage.service.js';
import { AlertRaiser } from './alerts/alert-raiser.service.js';
import { DevicesController } from './fleet/devices.controller.js';
import { FleetService } from './fleet/fleet.service.js';
import { OfflineWatcher } from './fleet/offline.watcher.js';
import { IngestController } from './telemetry/ingest.controller.js';
import { IngestService } from './telemetry/ingest.service.js';
import { TelemetryService } from './telemetry/telemetry.service.js';
import { AnimalCollarController } from './telemetry/animal-collar.controller.js';
import { GeoService } from './geo/geo.service.js';
import { MapController } from './geo/map.controller.js';
import { AlertsController } from './alerts/alerts.controller.js';
import { AlertsService } from './alerts/alerts.service.js';
import { DashboardController } from './alerts/dashboard.controller.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { NotificationsWatcher } from './notifications/notifications.watcher.js';
import { RealtimeService } from './realtime/realtime.service.js';
import { RealtimeGateway } from './realtime/realtime.gateway.js';
import { VetsController } from './vets/vets.controller.js';
import { VetsService } from './vets/vets.service.js';
import { ConfigService } from '@nestjs/config';
import type { Env } from './config/env.js';
import { BillingController } from './billing/billing.controller.js';
import { SettingsController } from './settings/settings.controller.js';
import { SettingsService } from './settings/settings.service.js';
import { BillingService } from './billing/billing.service.js';
import { BillingWatcher } from './billing/billing.watcher.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { AuditController } from './audit/audit.controller.js';
import { PAYMENT_GATEWAY, SandboxGateway } from './billing/payment-gateway.js';
import { TransfersController } from './transfers/transfers.controller.js';
import { TransfersService } from './transfers/transfers.service.js';
import { PassportService } from './passport/passport.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    RedisModule,
    AccessModule,
    AuthModule,
  ],
  controllers: [
    HealthController,
    MetaController,
    FarmsController,
    UsersController,
    AnimalsController,
    BreedersController,
    DevicesController,
    IngestController,
    AnimalCollarController,
    MapController,
    AlertsController,
    NotificationsController,
    DashboardController,
    VetsController,
    BillingController,
    SettingsController,
    ReportsController,
    AuditController,
    TransfersController,
  ],
  providers: [
    AnimalsService,
    BreedersService,
    StorageService,
    AlertRaiser,
    FleetService,
    OfflineWatcher,
    IngestService,
    TelemetryService,
    GeoService,
    AlertsService,
    NotificationsService,
    NotificationsWatcher,
    RealtimeService,
    RealtimeGateway,
    VetsService,
    BillingService,
    SettingsService,
    ReportsService,
    BillingWatcher,
    TransfersService,
    PassportService,
    {
      provide: PAYMENT_GATEWAY,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new SandboxGateway(config.get('PAYMENT_WEBHOOK_SECRET', { infer: true })),
    },
  ],
})
export class AppModule {}
