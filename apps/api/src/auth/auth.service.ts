import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AUTH_RULES,
  BREEDER_ROLES,
  isSenegalMobile,
  isStaffRole,
  normalizeSenegalPhone,
} from '@xellou/shared';
import QRCode from 'qrcode';
import type { Env } from '../config/env.js';
import type { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decryptSecret, DUMMY_PASSWORD_HASH, encryptSecret, verifyPassword } from './crypto.js';
import { MfaService } from './mfa.service.js';
import { OtpService } from './otp.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { type IssuedSession, type SessionMeta, SessionsService } from './sessions.service.js';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp.js';
import { TokensService } from './tokens.service.js';

export interface Me {
  id: string;
  fullName: string;
  role: Role;
  language: string;
  phone: string | null;
  email: string | null;
  mfaEnabled: boolean;
  farms: { id: string; name: string; region: string }[];
}

export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  user: Me;
  session: IssuedSession;
}

export type StaffLoginResult =
  | { mfa: 'none'; login: LoginResult }
  | { mfa: 'totp'; challengeId: string }
  | { mfa: 'enroll'; challengeId: string; secret: string; otpauthUrl: string; qrDataUrl: string };

const ISSUER = 'Xellou Sam';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokensService,
    private readonly sessions: SessionsService,
    private readonly mfa: MfaService,
    private readonly limits: RateLimitService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ───────────── Éleveurs : téléphone + code SMS ─────────────

  /**
   * Même réponse que le numéro soit inscrit ou non : on ne révèle pas qui est client
   * (dans un contexte de vol de bétail, savoir qui possède des bêtes de valeur est sensible).
   */
  async requestOtp(phone: string, ip: string): Promise<void> {
    if (!isSenegalMobile(phone)) {
      throw new HttpException(
        { message: 'Numéro de mobile invalide.', code: 'invalid_phone' },
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.otp.assertCanSend(phone, ip);
    const user = await this.prisma.user.findFirst({
      where: { phone, status: 'active', role: { in: [...BREEDER_ROLES] } },
      select: { id: true },
    });
    if (user) await this.otp.send(phone);
  }

  async verifyOtp(phone: string, code: string, meta: SessionMeta): Promise<LoginResult> {
    const res = await this.otp.check(phone, code);
    if (!res.ok) {
      if (res.reason === 'locked') {
        throw new HttpException(
          { message: 'Trop d’essais. Demandez un nouveau code.', code: 'otp_locked' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new UnauthorizedException({
        message:
          res.reason === 'expired' ? 'Code expiré. Demandez un nouveau code.' : 'Code incorrect.',
        code: res.reason === 'expired' ? 'otp_expired' : 'otp_invalid',
        attemptsLeft: res.attemptsLeft,
      });
    }
    const user = await this.prisma.user.findFirst({
      where: { phone, status: 'active', role: { in: [...BREEDER_ROLES] } },
      select: { id: true, role: true },
    });
    if (!user)
      throw new UnauthorizedException({
        message: 'Code incorrect.',
        code: 'otp_invalid',
        attemptsLeft: 0,
      });
    await this.audit(user.id, 'auth.login_otp');
    return this.issue(user.id, user.role, meta);
  }

  // ───────────── Équipe : e-mail + mot de passe + 2FA obligatoire ─────────────

  /** Mode test : actif seulement hors production ET si DEV_LOGIN_ANY=true. */
  devLoginAnyEnabled(): boolean {
    return (
      this.config.get('NODE_ENV', { infer: true }) !== 'production' &&
      this.config.get('DEV_LOGIN_ANY', { infer: true })
    );
  }

  async staffLogin(
    email: string,
    password: string,
    meta: SessionMeta = {},
  ): Promise<StaffLoginResult> {
    const normalized = email.trim().toLowerCase();
    if (this.devLoginAnyEnabled())
      return { mfa: 'none', login: await this.devLogin(normalized, meta) };
    const lockKey = `staff-login:${normalized}`;
    const lock = await this.limits.peek(lockKey);
    if (lock.count >= AUTH_RULES.staffMaxFailedLogins) {
      throw new HttpException(
        {
          message: 'Compte temporairement bloqué après plusieurs échecs.',
          code: 'account_locked',
          retryAfterSeconds: lock.retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const user = await this.prisma.user.findUnique({ where: { email: normalized } });
    const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !valid || !isStaffRole(user.role) || user.status !== 'active') {
      await this.limits.hit(
        lockKey,
        AUTH_RULES.staffMaxFailedLogins,
        AUTH_RULES.staffLockMinutes * 60,
      );
      throw new UnauthorizedException({
        message: 'E-mail ou mot de passe incorrect.',
        code: 'invalid_credentials',
      });
    }
    await this.limits.reset(lockKey);

    if (user.totpEnabledAt && user.totpSecret) {
      return { mfa: 'totp', challengeId: await this.mfa.create(user.id) };
    }
    // Première connexion : activation obligatoire de la double authentification.
    const secret = generateTotpSecret();
    const url = otpauthUrl(ISSUER, normalized, secret);
    return {
      mfa: 'enroll',
      challengeId: await this.mfa.create(user.id, secret),
      secret,
      otpauthUrl: url,
      qrDataUrl: await QRCode.toDataURL(url, {
        margin: 1,
        width: 220,
        color: { dark: '#0E3B2E', light: '#FFFFFF' },
      }),
    };
  }

  async staffMfa(challengeId: string, code: string, meta: SessionMeta): Promise<LoginResult> {
    const challenge = await this.mfa.get(challengeId);
    if (!challenge)
      throw new UnauthorizedException({
        message: 'Étape expirée. Reconnectez-vous.',
        code: 'mfa_expired',
      });
    const user = await this.prisma.user.findUnique({ where: { id: challenge.userId } });
    if (!user || user.status !== 'active' || !isStaffRole(user.role)) {
      await this.mfa.consume(challengeId);
      throw new UnauthorizedException({
        message: 'Étape expirée. Reconnectez-vous.',
        code: 'mfa_expired',
      });
    }
    const key = this.config.get('TOTP_ENC_KEY', { infer: true });
    const secret =
      challenge.pendingSecret ?? (user.totpSecret ? decryptSecret(user.totpSecret, key) : null);
    const step = secret ? verifyTotp(secret, code) : null;
    if (step === null || !(await this.mfa.markTotpStepUsed(user.id, step))) {
      const remaining = await this.mfa.fail(challengeId, challenge);
      throw new UnauthorizedException({
        message: remaining ? 'Code incorrect.' : 'Trop d’essais. Reconnectez-vous.',
        code: remaining ? 'mfa_invalid' : 'mfa_expired',
      });
    }
    await this.mfa.consume(challengeId);
    if (challenge.pendingSecret) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          totpSecret: encryptSecret(challenge.pendingSecret, key),
          totpEnabledAt: new Date(),
        },
      });
      await this.audit(user.id, 'auth.totp_enrolled');
    }
    await this.audit(user.id, 'auth.login_staff');
    return this.issue(user.id, user.role, meta);
  }

  /**
   * Mode test : ouvre une session équipe sans vérifier le mot de passe ni la 2FA.
   * E-mail d'un membre de l'équipe → ce compte ; sinon → le premier Super Admin.
   */
  private async devLogin(email: string, meta: SessionMeta): Promise<LoginResult> {
    const user =
      (await this.prisma.user.findFirst({
        where: { email, status: 'active', role: { notIn: [...BREEDER_ROLES] } },
        select: { id: true, role: true },
      })) ??
      (await this.prisma.user.findFirst({
        where: { role: 'super_admin', status: 'active' },
        orderBy: { createdAt: 'asc' },
        select: { id: true, role: true },
      }));
    if (!user)
      throw new UnauthorizedException({
        message: 'Aucun compte équipe en base : lancez « npm run db:seed ».',
        code: 'invalid_credentials',
      });
    await this.audit(user.id, 'auth.login_dev_any');
    return this.issue(user.id, user.role, meta);
  }

  /**
   * Éleveurs, n'importe quel code accepté : en développement (DEV_LOGIN_ANY) ou en démonstration
   * en ligne (préproduction + DEMO_ANY_CODE). Jamais en production (refusé au démarrage).
   */
  anyBreederCodeEnabled(): boolean {
    return (
      this.devLoginAnyEnabled() ||
      (this.config.get('APP_ENV', { infer: true }) === 'staging' &&
        this.config.get('DEMO_ANY_CODE', { infer: true }))
    );
  }

  /**
   * Mode test : ouvre une session éleveur sans code.
   * Numéro d'un éleveur inscrit → ce compte ; sinon → le premier éleveur (Moussa en démo).
   */
  async devBreederLogin(phone: string, meta: SessionMeta): Promise<LoginResult> {
    if (!this.anyBreederCodeEnabled()) throw new UnauthorizedException();
    const normalized = normalizeSenegalPhone(phone);
    const user =
      (normalized &&
        (await this.prisma.user.findFirst({
          where: { phone: normalized, status: 'active', role: { in: [...BREEDER_ROLES] } },
          select: { id: true, role: true },
        }))) ||
      (await this.prisma.user.findFirst({
        where: { role: 'breeder_owner', status: 'active' },
        orderBy: [{ createdAt: 'asc' }, { phone: 'asc' }],
        select: { id: true, role: true },
      }));
    if (!user)
      throw new UnauthorizedException({
        message: 'Aucun éleveur en base : lancez « npm run db:seed ».',
        code: 'otp_invalid',
        attemptsLeft: 0,
      });
    await this.audit(user.id, 'auth.login_dev_any');
    return this.issue(user.id, user.role, meta);
  }

  // ───────────── Sessions ─────────────

  async refresh(refreshToken: string, meta: SessionMeta): Promise<LoginResult> {
    const res = await this.sessions.rotate(refreshToken, meta);
    if (!res.ok)
      throw new UnauthorizedException({
        message: 'Session expirée. Reconnectez-vous.',
        code: 'session_expired',
      });
    const accessToken = await this.tokens.signAccess({
      sub: res.userId,
      role: res.role,
      sid: res.session.sessionId,
    });
    return {
      accessToken,
      expiresIn: AUTH_RULES.accessTokenTtlSeconds,
      user: await this.me(res.userId),
      session: res.session,
    };
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.sessions.revokeByToken(refreshToken);
  }

  async me(userId: string): Promise<Me> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        farmsOwned: { select: { id: true, name: true, region: true } },
        farmMembers: { select: { farm: { select: { id: true, name: true, region: true } } } },
      },
    });
    if (!u) throw new ForbiddenException({ message: 'Compte introuvable.', code: 'forbidden' });
    const farms = [...u.farmsOwned, ...u.farmMembers.map((m) => m.farm)];
    return {
      id: u.id,
      fullName: u.fullName,
      role: u.role,
      language: u.language,
      phone: u.phone,
      email: u.email,
      mfaEnabled: !!u.totpEnabledAt,
      farms: [...new Map(farms.map((f) => [f.id, f])).values()],
    };
  }

  private async issue(userId: string, role: Role, meta: SessionMeta): Promise<LoginResult> {
    const session = await this.sessions.create(userId, role, meta);
    const accessToken = await this.tokens.signAccess({ sub: userId, role, sid: session.sessionId });
    return {
      accessToken,
      expiresIn: AUTH_RULES.accessTokenTtlSeconds,
      user: await this.me(userId),
      session,
    };
  }

  private async audit(actorId: string, action: string) {
    await this.prisma.auditLog.create({
      data: { actorId, action, entity: 'user', entityId: actorId },
    });
  }
}
