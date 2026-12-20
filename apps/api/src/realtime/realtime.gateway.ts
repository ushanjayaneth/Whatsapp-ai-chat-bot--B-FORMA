import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { WebSocketGateway, WebSocketServer, type OnGatewayConnection, type OnGatewayInit } from '@nestjs/websockets';
import type { IncomingHttpHeaders } from 'node:http';
import type { Namespace, Socket } from 'socket.io';
import { REALTIME_NAMESPACE } from '@forma/shared';
import { SESSION_COOKIE, SessionService } from '../auth/session.service';
import { ENV, type Env } from '../config/env';
import { RealtimeService, tenantRoom } from './realtime.service';

function readCookie(headers: IncomingHttpHeaders, name: string): string | null {
  const raw = headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Socket.IO endpoint for live updates. A connection is accepted only with a valid, fully signed-in session cookie from
 * an allowed origin (browsers do not apply the same-origin policy to WebSockets, so the Origin check is what stops
 * another website from opening a socket with the visitor's cookie). Sockets of sessions that were ended are dropped
 * within 30 seconds.
 */
@Injectable()
@WebSocketGateway({ namespace: REALTIME_NAMESPACE })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnApplicationShutdown {
  @WebSocketServer() private server!: Namespace;
  private sweeper: NodeJS.Timeout | null = null;

  constructor(
    private readonly realtime: RealtimeService,
    private readonly sessions: SessionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  afterInit(namespace: Namespace): void {
    this.realtime.attach(namespace);
    this.sweeper = setInterval(() => void this.dropEndedSessions(), 30_000);
    this.sweeper.unref();
  }

  async handleConnection(socket: Socket): Promise<void> {
    try {
      const origin = socket.handshake.headers.origin;
      if (origin && !this.env.allowedOrigins.includes(origin)) return void socket.disconnect(true);

      const token = readCookie(socket.handshake.headers, SESSION_COOKIE);
      const session = token ? await this.sessions.resolve(token) : null;
      if (!session || !session.mfaVerified || !session.tenantId || session.tenantStatus === 'SUSPENDED') {
        return void socket.disconnect(true);
      }
      socket.data.sessionId = session.sessionId;
      const permissions = new Set(session.permissions);
      await socket.join(tenantRoom(session.tenantId, 'all'));
      if (permissions.has('conversations:read')) await socket.join(tenantRoom(session.tenantId, 'conversations'));
      if (permissions.has('inventory:read')) await socket.join(tenantRoom(session.tenantId, 'inventory'));
    } catch {
      socket.disconnect(true);
    }
  }

  private async dropEndedSessions(): Promise<void> {
    try {
      const sockets = [...this.server.sockets.values()];
      const ids = [...new Set(sockets.map((s) => s.data.sessionId as string | undefined).filter((v): v is string => !!v))];
      const active = await this.sessions.stillActive(ids);
      for (const s of sockets) {
        const id = s.data.sessionId as string | undefined;
        if (!id || !active.has(id)) s.disconnect(true);
      }
    } catch {
      // Try again on the next sweep.
    }
  }

  onApplicationShutdown(): void {
    if (this.sweeper) clearInterval(this.sweeper);
  }
}
