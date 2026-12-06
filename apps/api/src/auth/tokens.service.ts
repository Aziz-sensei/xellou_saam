import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AUTH_RULES } from '@xellou/shared';
import { jwtVerify, SignJWT } from 'jose';
import type { Env } from '../config/env.js';
import type { Role } from '../generated/prisma/enums.js';

const ISSUER = 'xellou-sam';
const AUDIENCE = 'xellou-sam-api';

export interface AccessClaims {
  sub: string;
  role: Role;
  sid: string;
}

/** Jetons d'accès courts (15 min, HS256). Gardés en mémoire côté Web, jamais dans le stockage du navigateur. */
@Injectable()
export class TokensService {
  private readonly key: Uint8Array;

  constructor(config: ConfigService<Env, true>) {
    this.key = new TextEncoder().encode(config.get('JWT_ACCESS_SECRET', { infer: true }));
  }

  async signAccess(claims: AccessClaims): Promise<string> {
    return new SignJWT({ role: claims.role, sid: claims.sid })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${AUTH_RULES.accessTokenTtlSeconds}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.sid !== 'string' ||
        typeof payload.role !== 'string'
      )
        return null;
      return { sub: payload.sub, sid: payload.sid, role: payload.role as Role };
    } catch {
      return null;
    }
  }
}
