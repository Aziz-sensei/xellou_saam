import { Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isStaffRole } from '@xellou/shared';
import type { Server, Socket } from 'socket.io';
import { AccessService } from '../access/access.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import { TokensService } from '../auth/tokens.service.js';
import { RealtimeService, rooms } from './realtime.service.js';

/** Revérification des sessions des navigateurs connectés (déconnexion, compte suspendu). */
const SESSION_CHECK_MS = 60_000;

interface SocketUser {
  id: string;
  sid: string;
}

/**
 * Canal temps réel du Web (Socket.IO, docs/02 §2 et §6.6), à l'adresse /api/v1/socket.io.
 * Le navigateur s'authentifie avec son jeton d'accès ; il rejoint son salon personnel,
 * ceux de ses fermes, et le salon « équipe » pour les comptes Xellou Sam.
 * Le canal est en lecture seule : les actions passent toujours par l'API REST.
 */
@WebSocketGateway({ path: '/api/v1/socket.io', serveClient: false })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  private readonly log = new Logger('Temps réel');
  private timer?: NodeJS.Timeout;
  @WebSocketServer() server!: Server;

  constructor(
    private readonly realtime: RealtimeService,
    private readonly tokens: TokensService,
    private readonly sessions: SessionsService,
    private readonly access: AccessService,
  ) {}

  afterInit(server: Server) {
    this.realtime.attach(server);
    this.timer = setInterval(() => void this.recheck(), SESSION_CHECK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async handleConnection(client: Socket) {
    const raw: unknown = client.handshake.auth?.token;
    const claims = typeof raw === 'string' ? await this.tokens.verifyAccess(raw) : null;
    if (!claims || !(await this.sessions.isActive(claims.sid, claims.sub))) {
      client.emit('auth_error', { code: 'unauthorized' });
      client.disconnect(true);
      return;
    }
    const user = { id: claims.sub, role: claims.role, sessionId: claims.sid };
    (client.data as { user?: SocketUser }).user = { id: user.id, sid: user.sessionId };
    const join = [rooms.user(user.id)];
    if (isStaffRole(user.role)) join.push(rooms.staff);
    else for (const f of (await this.access.farmIdsFor(user)) ?? []) join.push(rooms.farm(f));
    await client.join(join);
    client.emit('ready', { rooms: join.length });
  }

  private async recheck() {
    const sockets = await this.server.fetchSockets().catch(() => []);
    for (const s of sockets) {
      const u = (s.data as { user?: SocketUser }).user;
      if (!u || !(await this.sessions.isActive(u.sid, u.id))) {
        s.emit('auth_error', { code: 'session_ended' });
        s.disconnect(true);
      }
    }
    if (sockets.length) this.log.verbose(`${sockets.length} navigateur(s) connecté(s)`);
  }
}
