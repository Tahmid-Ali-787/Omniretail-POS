import jwt from 'jsonwebtoken';
import crypto from 'crypto';

export type UserRole = 'SUPER_ADMIN' | 'TENANT_OWNER' | 'STORE_MANAGER' | 'CASHIER' | 'INVENTORY_CLERK';

export interface TokenPayload {
  userId: string;
  tenantId: string;
  branchId?: string;
  role: UserRole;
}

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'dev_access_secret_omniretail';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_omniretail';

// In-memory store for active rotating refresh token IDs (use Redis in production)
const activeRefreshTokens = new Set<string>();

/**
 * Stateless JWT Auth: 15-minute access tokens + rotating refresh tokens (NFR-SEC-02)
 */
export class JwtService {
  static issueTokenPair(payload: TokenPayload) {
    const jti = crypto.randomUUID();
    const accessToken = jwt.sign(payload, ACCESS_SECRET, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ ...payload, jti }, REFRESH_SECRET, { expiresIn: '7d' });
    activeRefreshTokens.add(jti);
    return { accessToken, refreshToken, expiresIn: 900 };
  }

  static verifyAccessToken(token: string): TokenPayload {
    return jwt.verify(token, ACCESS_SECRET) as TokenPayload;
  }

  static rotateRefreshToken(token: string) {
    const decoded = jwt.verify(token, REFRESH_SECRET) as TokenPayload & { jti: string };
    if (!activeRefreshTokens.has(decoded.jti)) {
      throw new Error('Refresh token revoked or already rotated.');
    }
    // Revoke old refresh token immediately (rotation)
    activeRefreshTokens.delete(decoded.jti);
    return this.issueTokenPair({
      userId: decoded.userId,
      tenantId: decoded.tenantId,
      branchId: decoded.branchId,
      role: decoded.role,
    });
  }
}
