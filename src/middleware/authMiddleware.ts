import { Request, Response, NextFunction } from 'express';
import { JwtService, UserRole } from '../infrastructure/security/JwtService';
import { TokenService } from '../infrastructure/security/TokenService';
import { Permission, hasPermission } from '../config/permissions';
import { platformQuery } from '../infrastructure/db/pool';

export interface AuthRequest extends Request {
  auth?: {
    userId: string;
    sessionId: string;
    context: 'PLATFORM' | 'TENANT';
    tenantId?: string;
    membershipId?: string;
    role: UserRole;
    permissions: string[];
    email: string;
    name: string;
  };
  user?: {
    userId: string;
    sessionId: string;
    context: 'PLATFORM' | 'TENANT';
    tenantId?: string;
    membershipId?: string;
    role: UserRole;
    permissions: string[];
  };
  tenantId?: string;
  membershipId?: string;
  role?: UserRole;
  permissions?: string[];
  tenantStatus?: string;
}

export async function authenticateJwt(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.header('Authorization');
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
  }
  let payload;
  try {
    payload = JwtService.verifyAccess(header.slice(7));
  } catch {
    return res.status(401).json({ error: 'Access token expired or invalid.', code: 'TOKEN_INVALID' });
  }

  const session = await TokenService.loadSession(payload.sid);
  if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
    return res.status(401).json({ error: 'Session expired or revoked. Please sign in again.', code: 'SESSION_INVALID' });
  }
  if (session.user_id !== payload.sub || session.context !== payload.ctx) {
    return res.status(401).json({ error: 'Session context mismatch.', code: 'SESSION_MISMATCH' });
  }
  if (session.user_status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Account is not active.', code: 'ACCOUNT_DISABLED' });
  }

  if (payload.ctx === 'PLATFORM') {
    if (session.platform_role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Platform access revoked.', code: 'FORBIDDEN' });
    }
  } else {
    if (!payload.tid || !payload.mid) {
      return res.status(401).json({ error: 'Tenant context missing.', code: 'CONTEXT_INVALID' });
    }
    if (session.membership_status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Shop membership is suspended.', code: 'MEMBERSHIP_SUSPENDED' });
    }
    if (session.tenant_id !== payload.tid || session.membership_id !== payload.mid) {
      return res.status(401).json({ error: 'Tenant context mismatch.', code: 'CONTEXT_MISMATCH' });
    }
    req.tenantStatus = session.tenant_status;
  }

  const auth = {
    userId: payload.sub,
    sessionId: payload.sid,
    context: payload.ctx,
    tenantId: payload.tid,
    membershipId: payload.mid,
    role: payload.role,
    permissions: payload.perms || [],
    email: session.email,
    name: session.full_name || session.email,
  };
  req.auth = auth;
  req.user = auth;
  req.tenantId = payload.tid;
  req.membershipId = payload.mid;
  req.role = payload.role;
  req.permissions = auth.permissions;
  next();
}

export function requirePlatformAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
  if (req.auth.context !== 'PLATFORM' || req.auth.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Platform administration access required.', code: 'FORBIDDEN' });
  }
  next();
}

export function requireTenantContext(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
  if (req.auth.context !== 'TENANT' || !req.auth.tenantId) {
    return res.status(403).json({ error: 'A shop context is required for this operation.', code: 'TENANT_CONTEXT_REQUIRED' });
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    if (!roles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Your role is not permitted to perform this action.', code: 'FORBIDDEN' });
    }
    next();
  };
}

export function requirePermission(...permissions: Permission[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    const missing = permissions.filter((p) => !hasPermission(req.auth!.permissions, p));
    if (missing.length) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action.',
        code: 'PERMISSION_DENIED',
        missing,
      });
    }
    next();
  };
}

/**
 * Enforces subscription state on shop business routes. Billing routes are
 * mounted before this middleware so an expired owner can still pay.
 */
export async function requireActiveSubscription(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const tenantId = req.auth!.tenantId!;
    const tenant = await platformQuery<any>('SELECT status, name FROM tenants WHERE id=$1', [tenantId]);
    if (!tenant.rows[0]) return res.status(404).json({ error: 'Shop not found.' });
    if (tenant.rows[0].status === 'SUSPENDED') {
      return res.status(403).json({ error: 'This shop account is suspended. Contact OmniRetail support.', code: 'TENANT_SUSPENDED' });
    }
    const sub = await platformQuery<any>(
      `SELECT status, current_period_end, trial_ends_at, billing_interval
       FROM subscriptions WHERE tenant_id=$1
       ORDER BY created_at DESC LIMIT 1`,
      [tenantId]
    );
    const s = sub.rows[0];
    if (!s) {
      return res.status(402).json({ error: 'No subscription found. Choose a billing plan to continue.', code: 'SUBSCRIPTION_REQUIRED' });
    }
    const settings = await platformQuery<any>('SELECT grace_period_days FROM platform_settings WHERE id=1');
    const graceDays = Number(settings.rows[0]?.grace_period_days ?? 7);
    const now = Date.now();
    const end = s.current_period_end ? new Date(s.current_period_end).getTime() : 0;
    const trialEnd = s.trial_ends_at ? new Date(s.trial_ends_at).getTime() : 0;
    const inTrial = s.status === 'ACTIVE' && trialEnd > now;
    const active = s.status === 'ACTIVE' && (inTrial || end > now || !s.current_period_end);
    const grace = s.status === 'PAST_DUE' && end + graceDays * 86400000 > now;
    if (!active && !grace) {
      return res.status(402).json({
        error: 'Your subscription is not active. Please review billing to restore access.',
        code: 'SUBSCRIPTION_INACTIVE',
        status: s.status,
      });
    }
    next();
  } catch (err) {
    next(err);
  }
}
