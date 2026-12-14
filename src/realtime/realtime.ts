import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { JwtService } from '../infrastructure/security/JwtService';
import { TokenService } from '../infrastructure/security/TokenService';

/**
 * Socket.IO is a live-notification channel only. Dashboards still fetch
 * authoritative figures over REST and poll as a fallback, so a dropped socket
 * can never corrupt or fabricate financial data.
 */
let io: SocketIOServer | null = null;

export function initRealtime(httpServer: HttpServer, corsOrigins: string[]): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: { origin: corsOrigins, credentials: true },
    path: '/socket.io',
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket, next) => {
    try {
      const header = socket.handshake.headers.authorization;
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined);
      if (!token) return next(new Error('Authentication required.'));
      const payload = JwtService.verifyAccess(token);
      const session = await TokenService.loadSession(payload.sid);
      if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
        return next(new Error('Session expired or revoked.'));
      }
      if (session.user_id !== payload.sub || session.context !== payload.ctx) {
        return next(new Error('Session mismatch.'));
      }
      (socket.data as any).auth = payload;
      next();
    } catch {
      next(new Error('Authentication failed.'));
    }
  });

  io.on('connection', (socket) => {
    const auth = (socket.data as any).auth as { ctx: string; tid?: string };
    if (auth.ctx === 'TENANT' && auth.tid) socket.join(`tenant:${auth.tid}`);
    if (auth.ctx === 'PLATFORM') socket.join('platform');
    socket.emit('connected', {
      context: auth.ctx,
      tenantId: auth.tid || null,
      at: new Date().toISOString(),
    });
  });

  return io;
}

export function emitTenantEvent(tenantId: string, event: string, payload: unknown): void {
  io?.to(`tenant:${tenantId}`).emit(event, payload);
}

export function emitPlatformEvent(event: string, payload: unknown): void {
  io?.to('platform').emit(event, payload);
}

export function realtimeStats(): { connected: number } {
  return { connected: io?.engine?.clientsCount ?? 0 };
}
