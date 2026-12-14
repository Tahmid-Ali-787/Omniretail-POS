"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initRealtime = initRealtime;
exports.emitTenantEvent = emitTenantEvent;
exports.emitPlatformEvent = emitPlatformEvent;
exports.realtimeStats = realtimeStats;
const socket_io_1 = require("socket.io");
const JwtService_1 = require("../infrastructure/security/JwtService");
const TokenService_1 = require("../infrastructure/security/TokenService");
/**
 * Socket.IO is a live-notification channel only. Dashboards still fetch
 * authoritative figures over REST and poll as a fallback, so a dropped socket
 * can never corrupt or fabricate financial data.
 */
let io = null;
function initRealtime(httpServer, corsOrigins) {
    io = new socket_io_1.Server(httpServer, {
        cors: { origin: corsOrigins, credentials: true },
        path: '/socket.io',
        transports: ['websocket', 'polling'],
    });
    io.use(async (socket, next) => {
        try {
            const header = socket.handshake.headers.authorization;
            const token = socket.handshake.auth?.token ||
                (typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : undefined);
            if (!token)
                return next(new Error('Authentication required.'));
            const payload = JwtService_1.JwtService.verifyAccess(token);
            const session = await TokenService_1.TokenService.loadSession(payload.sid);
            if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
                return next(new Error('Session expired or revoked.'));
            }
            if (session.user_id !== payload.sub || session.context !== payload.ctx) {
                return next(new Error('Session mismatch.'));
            }
            socket.data.auth = payload;
            next();
        }
        catch {
            next(new Error('Authentication failed.'));
        }
    });
    io.on('connection', (socket) => {
        const auth = socket.data.auth;
        if (auth.ctx === 'TENANT' && auth.tid)
            socket.join(`tenant:${auth.tid}`);
        if (auth.ctx === 'PLATFORM')
            socket.join('platform');
        socket.emit('connected', {
            context: auth.ctx,
            tenantId: auth.tid || null,
            at: new Date().toISOString(),
        });
    });
    return io;
}
function emitTenantEvent(tenantId, event, payload) {
    io?.to(`tenant:${tenantId}`).emit(event, payload);
}
function emitPlatformEvent(event, payload) {
    io?.to('platform').emit(event, payload);
}
function realtimeStats() {
    return { connected: io?.engine?.clientsCount ?? 0 };
}
