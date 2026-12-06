import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/enums.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { SessionsService } from './sessions.service.js';
import { TokensService } from './tokens.service.js';

/**
 * Garde globale : toute route exige un jeton d'accès valide, sauf @Public().
 * La session est revérifiée en base à chaque requête : une déconnexion ou un vol déclaré prend effet immédiatement.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const claims = token ? await this.tokens.verifyAccess(token) : null;
    if (!claims || !(await this.sessions.isActive(claims.sid, claims.sub))) {
      throw new UnauthorizedException({ message: 'Connexion requise.', code: 'unauthorized' });
    }
    req.user = { id: claims.sub, role: claims.role, sessionId: claims.sid };

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (roles && !roles.includes(claims.role)) {
      throw new ForbiddenException({
        message: 'Accès non autorisé pour ce compte.',
        code: 'forbidden',
      });
    }
    return true;
  }
}
