import { CryptoService } from '../infrastructure/security/CryptoService';
import { JwtService, UserRole } from '../infrastructure/security/JwtService';
import { PinRateLimiter } from '../infrastructure/security/PinRateLimiter';
import { UnitOfWork } from '../infrastructure/db/UnitOfWork';

// Demo seeded accounts with salted SHA-256 hashes (used when DB isn't queried for auth)
const DEMO_USERS = [
  {
    id: '33333333-3333-3333-3333-333333333333',
    tenantId: '11111111-1111-1111-1111-111111111111',
    branchId: '22222222-2222-2222-2222-222222222222',
    role: 'CASHIER' as UserRole,
    email: 'cashier@omniretail.demo',
    passwordHash: CryptoService.hashSecret('cashier123'),
    managerPinHash: null,
  },
  {
    id: '33333333-3333-3333-3333-333333333334',
    tenantId: '11111111-1111-1111-1111-111111111111',
    branchId: '22222222-2222-2222-2222-222222222222',
    role: 'STORE_MANAGER' as UserRole,
    email: 'manager@omniretail.demo',
    passwordHash: CryptoService.hashSecret('manager123'),
    managerPinHash: CryptoService.hashSecret('123456'),
  },
];

export class AuthService {
  static login(email: string, password: string) {
    const user = DEMO_USERS.find((u) => u.email === email);
    if (!user || !CryptoService.verifySecret(password, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }
    const tokens = JwtService.issueTokenPair({
      userId: user.id,
      tenantId: user.tenantId,
      branchId: user.branchId,
      role: user.role,
    });
    return { user: { id: user.id, email: user.email, role: user.role, tenantId: user.tenantId }, ...tokens };
  }

  static async verifyManagerPin(params: {
    tenantId: string;
    actorUserId: string;
    managerEmail: string;
    pin: string;
    actionType: string;
    payloadSnapshot: Record<string, unknown>;
    persistAudit?: boolean;
  }) {
    const manager = DEMO_USERS.find((u) => u.email === params.managerEmail && u.role === 'STORE_MANAGER');
    if (!manager || !manager.managerPinHash) {
      throw new Error('Store Manager account not found.');
    }

    PinRateLimiter.checkLockout(manager.id);

    const valid = CryptoService.verifySecret(params.pin, manager.managerPinHash);
    if (!valid) {
      const remaining = PinRateLimiter.recordFailure(manager.id);
      throw new Error(
        remaining > 0
          ? `Invalid 6-digit Manager PIN. ${remaining} attempt(s) remaining before lockout.`
          : 'Manager PIN locked for 15 minutes after 5 consecutive failed attempts.'
      );
    }

    PinRateLimiter.reset(manager.id);

    let auditId = `AUD-${Date.now()}`;
    if (params.persistAudit) {
      auditId = await UnitOfWork.execute(params.tenantId, (uow) =>
        uow.audit.append({
          tenantId: params.tenantId,
          userId: params.actorUserId,
          authorizingManagerId: manager.id,
          actionType: params.actionType,
          payloadSnapshot: params.payloadSnapshot,
        })
      );
    }

    return { authorized: true, authorizingManagerId: manager.id, auditId };
  }
}
