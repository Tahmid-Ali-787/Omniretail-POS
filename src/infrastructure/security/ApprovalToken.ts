import crypto from 'crypto';
import { env } from '../../config/env';

/**
 * Short-lived, signed proof that a manager authorized a sensitive action
 * (for example a discount above the cashier limit). The POS cannot invent this
 * token, and checkout re-validates it server-side.
 */
export interface ApprovalPayload {
  tenantId: string;
  managerId: string;
  actorUserId: string;
  action: string;
  percent?: number;
  exp: number;
}

function sign(data: string): string {
  return crypto.createHmac('sha256', env.accessSecret).update(data).digest('base64url');
}

export function issueApprovalToken(payload: Omit<ApprovalPayload, 'exp'>, ttlSeconds = 600): string {
  const full: ApprovalPayload = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyApprovalToken(
  token: string | undefined,
  expected: { tenantId: string; actorUserId: string; action: string; percent?: number }
): ApprovalPayload | null {
  if (!token || !token.includes('.')) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expectedSignature = sign(body);
  if (
    expectedSignature.length !== signature.length ||
    !crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature))
  ) {
    return null;
  }
  let payload: ApprovalPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (payload.exp * 1000 < Date.now()) return null;
  if (payload.tenantId !== expected.tenantId) return null;
  if (payload.actorUserId !== expected.actorUserId) return null;
  if (payload.action !== expected.action) return null;
  if (expected.percent !== undefined && Number(payload.percent) < Number(expected.percent)) return null;
  return payload;
}
