import type { Role } from '../generated/prisma/enums.js';

/** Utilisateur authentifié attaché à la requête par AccessGuard. */
export interface AuthUser {
  id: string;
  role: Role;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}
