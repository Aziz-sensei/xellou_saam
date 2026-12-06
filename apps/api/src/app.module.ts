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
  ],
  providers: [AnimalsService, BreedersService, StorageService],
})
export class AppModule {}
