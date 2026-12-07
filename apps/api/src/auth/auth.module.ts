import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessGuard } from './access.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa.service.js';
import { OtpService } from './otp.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionsService } from './sessions.service.js';
import { DevSmsProvider, SMS_PROVIDER } from './sms.provider.js';
import { TokensService } from './tokens.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    OtpService,
    TokensService,
    SessionsService,
    MfaService,
    RateLimitService,
    DevSmsProvider,
    { provide: SMS_PROVIDER, useExisting: DevSmsProvider },
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [SessionsService, TokensService, SMS_PROVIDER],
})
export class AuthModule {}
