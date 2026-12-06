import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/enums.js';
import type { AuthUser } from './types.js';

export const IS_PUBLIC = 'xs:isPublic';
export const ROLES = 'xs:roles';

/** Route accessible sans connexion. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route réservée à certains rôles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Utilisateur connecté (garanti par AccessGuard sur les routes non publiques). */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request>();
  return req.user!;
});
