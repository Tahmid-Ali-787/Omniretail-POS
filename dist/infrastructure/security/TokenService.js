"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TokenService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const pool_1 = require("../db/pool");
const permissions_1 = require("../../config/permissions");
const JwtService_1 = require("./JwtService");
const PasswordService_1 = require("./PasswordService");
const REFRESH_TTL_MS = () => Number(process.env.JWT_REFRESH_TTL_DAYS || 7) * 24 * 60 * 60 * 1000;
class TokenService {
    static async createSession(ctx, meta = {}) {
        const sessionId = crypto_1.default.randomUUID();
        const jti = crypto_1.default.randomUUID();
        const refreshToken = JwtService_1.JwtService.signRefresh({ sub: ctx.userId, sid: sessionId, jti });
        const accessToken = JwtService_1.JwtService.signAccess({
            sub: ctx.userId,
            sid: sessionId,
            ctx: ctx.context,
            tid: ctx.tenantId,
            mid: ctx.membershipId,
            role: ctx.role,
            perms: ctx.permissions,
        });
        const expiresAt = new Date(Date.now() + REFRESH_TTL_MS());
        await (0, pool_1.query)(`INSERT INTO auth_sessions
         (id, user_id, jti, refresh_token_hash, context, tenant_id, membership_id, user_agent, ip_address, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [sessionId, ctx.userId, jti, (0, PasswordService_1.sha256)(refreshToken), ctx.context,
            ctx.tenantId || null, ctx.membershipId || null, meta.userAgent || null,
            meta.ip || null, expiresAt]);
        return {
            accessToken, refreshToken, sessionId,
            expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
            context: ctx.context, tenantId: ctx.tenantId, membershipId: ctx.membershipId,
            role: ctx.role, permissions: ctx.permissions,
        };
    }
    static async rotate(refreshToken, meta = {}) {
        let decoded;
        try {
            decoded = JwtService_1.JwtService.verifyRefresh(refreshToken);
        }
        catch {
            throw new Error('Refresh token expired or invalid.');
        }
        const result = await (0, pool_1.platformQuery)(`SELECT s.*, u.status AS user_status, u.platform_role,
              m.status AS membership_status, m.role AS membership_role, m.tenant_id AS membership_tenant,
              t.status AS tenant_status
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN tenant_memberships m ON m.id = s.membership_id
       LEFT JOIN tenants t ON t.id = s.tenant_id
       WHERE s.id = $1`, [decoded.sid]);
        if (result.rows.length === 0)
            throw new Error('Session not found.');
        const s = result.rows[0];
        if (s.revoked_at)
            throw new Error('Session has been revoked.');
        if (new Date(s.expires_at).getTime() < Date.now())
            throw new Error('Session expired.');
        if (s.jti !== decoded.jti)
            throw new Error('Refresh token already rotated.');
        if (s.refresh_token_hash !== (0, PasswordService_1.sha256)(refreshToken))
            throw new Error('Refresh token mismatch.');
        if (s.user_id !== decoded.sub)
            throw new Error('Refresh token subject mismatch.');
        if (s.user_status !== 'ACTIVE')
            throw new Error('Account is not active.');
        if (s.context === 'PLATFORM' && s.platform_role !== 'SUPER_ADMIN')
            throw new Error('Platform access revoked.');
        if (s.context === 'TENANT') {
            if (!s.membership_id || s.membership_status !== 'ACTIVE')
                throw new Error('Shop membership is not active.');
            if (s.tenant_status === 'SUSPENDED')
                throw new Error('Shop is suspended.');
        }
        const role = (s.context === 'PLATFORM' ? 'SUPER_ADMIN' : s.membership_role);
        const membershipPermissions = s.membership_id
            ? (await (0, pool_1.platformQuery)('SELECT permissions FROM tenant_memberships WHERE id=$1', [s.membership_id])).rows[0]?.permissions || []
            : [];
        const permissions = (0, permissions_1.resolvePermissions)(role, membershipPermissions);
        const newJti = crypto_1.default.randomUUID();
        const newRefresh = JwtService_1.JwtService.signRefresh({ sub: s.user_id, sid: s.id, jti: newJti });
        await (0, pool_1.query)(`UPDATE auth_sessions
       SET jti=$1, refresh_token_hash=$2, rotated_at=NOW(), expires_at=$3, ip_address=COALESCE($4, ip_address)
       WHERE id=$5 AND revoked_at IS NULL`, [newJti, (0, PasswordService_1.sha256)(newRefresh), new Date(Date.now() + REFRESH_TTL_MS()), meta.ip || null, s.id]);
        const accessToken = JwtService_1.JwtService.signAccess({
            sub: s.user_id, sid: s.id, ctx: s.context, tid: s.tenant_id || undefined,
            mid: s.membership_id || undefined, role, perms: permissions,
        });
        return {
            accessToken, refreshToken: newRefresh, sessionId: s.id,
            expiresIn: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
            context: s.context, tenantId: s.tenant_id || undefined,
            membershipId: s.membership_id || undefined, role, permissions,
        };
    }
    static async loadSession(sessionId) {
        const result = await (0, pool_1.platformQuery)(`SELECT s.id, s.user_id, s.context, s.tenant_id, s.membership_id, s.revoked_at, s.expires_at,
              u.status AS user_status, u.platform_role, u.email, u.full_name,
              m.status AS membership_status, m.role AS membership_role,
              t.status AS tenant_status, t.name AS tenant_name
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN tenant_memberships m ON m.id = s.membership_id
       LEFT JOIN tenants t ON t.id = s.tenant_id
       WHERE s.id = $1`, [sessionId]);
        return result.rows[0] || null;
    }
    static async revokeSession(sessionId, userId) {
        await (0, pool_1.query)(`UPDATE auth_sessions SET revoked_at = NOW()
       WHERE id = $1 AND revoked_at IS NULL ${userId ? 'AND user_id = $2' : ''}`, userId ? [sessionId, userId] : [sessionId]);
    }
    static async revokeSessionsForUser(userId) {
        await (0, pool_1.query)('UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
    }
    static async cleanupExpired() {
        await (0, pool_1.query)(`DELETE FROM auth_sessions WHERE expires_at < NOW() - INTERVAL '30 days'`);
        await (0, pool_1.query)(`DELETE FROM password_reset_tokens WHERE expires_at < NOW() - INTERVAL '30 days'`);
    }
    static async rehashIfNeeded(userId, plain, storedHash) {
        if (!PasswordService_1.PasswordService.needsRehash(storedHash))
            return;
        const newHash = await PasswordService_1.PasswordService.hash(plain);
        await (0, pool_1.query)('UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2', [newHash, userId]);
    }
}
exports.TokenService = TokenService;
