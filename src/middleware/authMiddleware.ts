import { Request, Response, NextFunction } from 'express';
import { JwtService, TokenPayload, UserRole } from '../infrastructure/security/JwtService';

export interface AuthRequest extends Request {
  user?: TokenPayload;
  tenantId?: string;
}

/**
 * Verifies Bearer JWT and attaches user + tenantId context (NFR-SEC-02)
 */
export function authenticateJwt(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization Bearer token.' });
  }
  try {
    const payload = JwtService.verifyAccessToken(authHeader.slice(7));
    req.user = payload;
    req.tenantId = payload.tenantId;
    next();
  } catch {
    return res.status(401).json({ error: 'Access token expired or invalid.' });
  }
}

/**
 * Role-Based Access Control (RBAC) Proxy/Decorator Guard (FR-EMP-01)
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthenticated request.' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Role '${req.user.role}' lacks permission. Required: ${allowedRoles.join(', ')}`,
      });
    }
    next();
  };
}
