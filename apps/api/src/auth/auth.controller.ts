import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AUTH_RULES, normalizeSenegalPhone } from '@xellou/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Env } from '../config/env.js';
import { API_PREFIX } from '../setup.js';
import { AuthService, type LoginResult } from './auth.service.js';
import { CurrentUser, Public } from './decorators.js';
import { DevSmsProvider } from './sms.provider.js';
import type { AuthUser } from './types.js';

export const REFRESH_COOKIE = 'xs_rt';
/** En-tête exigé sur les routes qui lisent le cookie : un formulaire d'un autre site ne peut pas l'ajouter (CSRF). */
export const CSRF_HEADER = 'x-xellou-csrf';

const phoneField = z
  .string()
  .max(30)
  .transform((v, ctx) => {
    const p = normalizeSenegalPhone(v);
    if (!p) ctx.addIssue({ code: 'custom', message: 'Numéro de téléphone invalide' });
    return p ?? '';
  });

const OtpRequest = z.object({ phone: phoneField });
const OtpVerify = z.object({
  phone: phoneField,
  code: z.string().regex(/^\d{6}$/, '6 chiffres attendus'),
});
const StaffLogin = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
const StaffMfa = z.object({
  challengeId: z.string().min(10).max(100),
  code: z.string().regex(/^\d{6}$/, '6 chiffres attendus'),
});

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
    private readonly devSms: DevSmsProvider,
  ) {}

  @Public()
  @Post('otp/request')
  @HttpCode(202)
  @ApiOperation({
    summary:
      'Éleveur : recevoir un code par SMS (réponse identique que le numéro soit inscrit ou non)',
  })
  async requestOtp(
    @Body(new ZodPipe(OtpRequest)) body: z.infer<typeof OtpRequest>,
    @Req() req: Request,
  ) {
    await this.auth.requestOtp(body.phone, req.ip ?? 'unknown');
    return {
      sent: true,
      expiresInSeconds: AUTH_RULES.otpTtlSeconds,
      resendInSeconds: AUTH_RULES.otpResendCooldownSeconds,
      devMode: this.isDevSms(),
    };
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Éleveur : valider le code reçu et ouvrir une session' })
  async verifyOtp(
    @Body(new ZodPipe(OtpVerify)) body: z.infer<typeof OtpVerify>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.verifyOtp(body.phone, body.code, this.meta(req)));
  }

  @Public()
  @Post('staff/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Équipe : e-mail + mot de passe (étape 1/2)' })
  staffLogin(@Body(new ZodPipe(StaffLogin)) body: z.infer<typeof StaffLogin>) {
    return this.auth.staffLogin(body.email, body.password);
  }

  @Public()
  @Post('staff/mfa')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Équipe : code de l’application d’authentification (étape 2/2, ou activation)',
  })
  async staffMfa(
    @Body(new ZodPipe(StaffMfa)) body: z.infer<typeof StaffMfa>,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.staffMfa(body.challengeId, body.code, this.meta(req)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Renouveler la session (cookie + en-tête x-xellou-csrf)' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertCsrf(req);
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!token)
      throw new UnauthorizedException({
        message: 'Session expirée. Reconnectez-vous.',
        code: 'session_expired',
      });
    try {
      return this.respond(res, await this.auth.refresh(token, this.meta(req)));
    } catch (e) {
      this.clearCookie(res);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Se déconnecter (révoque la session)' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertCsrf(req);
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE] as string | undefined);
    this.clearCookie(res);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Compte connecté et exploitations accessibles' })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Public()
  @Get('dev/sms/:phone')
  @ApiOperation({ summary: 'Développement uniquement : derniers SMS simulés pour un numéro' })
  async devOutbox(@Param('phone') phone: string) {
    if (!this.isDevSms()) throw new NotFoundException();
    const p = normalizeSenegalPhone(phone);
    if (!p) return { messages: [] };
    return { messages: await this.devSms.outbox(p) };
  }

  private isDevSms() {
    return (
      this.config.get('NODE_ENV', { infer: true }) !== 'production' &&
      this.config.get('SMS_PROVIDER', { infer: true }) === 'dev'
    );
  }

  private respond(res: Response, r: LoginResult) {
    res.cookie(REFRESH_COOKIE, r.session.refreshToken, {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      sameSite: 'strict',
      path: `/${API_PREFIX}/auth`,
      expires: r.session.expiresAt,
    });
    return { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user };
  }

  private clearCookie(res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: `/${API_PREFIX}/auth` });
  }

  private assertCsrf(req: Request) {
    if (req.headers[CSRF_HEADER] !== '1') {
      throw new ForbiddenException({ message: 'Requête refusée.', code: 'csrf_failed' });
    }
  }

  private meta(req: Request) {
    return { userAgent: req.headers['user-agent'], ip: req.ip };
  }
}
