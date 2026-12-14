import jwt from 'jsonwebtoken';
import { env } from '../../config/env';

export type UserRole = 'SUPER_ADMIN' | 'TENANT_OWNER' | 'STORE_MANAGER' | 'CASHIER' | 'INVENTORY_CLERK';
export type AuthContext = 'PLATFORM' | 'TENANT';

export interface AccessTokenPayload {
  sub: string;                // user id
  sid: string;                // session id
  ctx: AuthContext;
  tid?: string;               // tenant id for TENANT context
  mid?: string;               // membership id for TENANT context
  role: UserRole;
  perms: string[];
  ptype: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  ptype: 'refresh';
}

/**
 * JWT issuing/verification only. Refresh-token persistence and rotation live in
 * TokenService so logout and context switches can be revoked server-side.
 */
export class JwtService {
  static signAccess(payload: Omit<AccessTokenPayload, 'ptype'>): string {
    return jwt.sign({ ...payload, ptype: 'access' }, env.accessSecret, {
      expiresIn: env.accessTtlSeconds,
      issuer: 'omniretail',
      audience: 'omniretail-app',
    });
  }

  static signRefresh(payload: Omit<RefreshTokenPayload, 'ptype'>): string {
    return jwt.sign({ ...payload, ptype: 'refresh' }, env.refreshSecret, {
      expiresIn: `${env.refreshTtlDays}d`,
      issuer: 'omniretail',
      audience: 'omniretail-refresh',
    });
  }

  static verifyAccess(token: string): AccessTokenPayload {
    const decoded = jwt.verify(token, env.accessSecret, {
      issuer: 'omniretail',
      audience: 'omniretail-app',
    }) as AccessTokenPayload;
    if (decoded.ptype !== 'access') throw new Error('Not an access token.');
    return decoded;
  }

  static verifyRefresh(token: string): RefreshTokenPayload {
    const decoded = jwt.verify(token, env.refreshSecret, {
      issuer: 'omniretail',
      audience: 'omniretail-refresh',
    }) as RefreshTokenPayload;
    if (decoded.ptype !== 'refresh') throw new Error('Not a refresh token.');
    return decoded;
  }
}
