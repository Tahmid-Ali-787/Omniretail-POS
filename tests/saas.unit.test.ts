import assert from 'assert';
import { randomUUID } from 'crypto';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test-access-secret-12345678901234567890';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-12345678901234567890';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/omniretail_pos';

import { PasswordService } from '../src/infrastructure/security/PasswordService';
import { issueApprovalToken, verifyApprovalToken } from '../src/infrastructure/security/ApprovalToken';

async function main() {
  assert.strictEqual(PasswordService.validate('short'), 'Password must be at least 8 characters.');
  assert.strictEqual(PasswordService.validate('NoNumbersHere'), 'Password must contain at least one letter and one number.');
  assert.strictEqual(PasswordService.validate('GoodPass123!'), null);

  const hash = await PasswordService.hash('GoodPass123!');
  assert.ok(hash.startsWith('$2'));
  assert.strictEqual(await PasswordService.verify('GoodPass123!', hash), true);
  assert.strictEqual(await PasswordService.verify('wrong-pass', hash), false);
  assert.strictEqual(await PasswordService.verify('GoodPass123!', ''), false);

  const tenantId = randomUUID();
  const actorUserId = randomUUID();
  const token = issueApprovalToken({
    tenantId,
    managerId: randomUUID(),
    actorUserId,
    action: 'DISCOUNT_OVERRIDE',
    percent: 15,
  });
  const payload = verifyApprovalToken(token, { tenantId, actorUserId, action: 'DISCOUNT_OVERRIDE', percent: 15 });
  assert.ok(payload);
  assert.strictEqual(payload.percent, 15);
  assert.strictEqual(verifyApprovalToken(token + 'x', { tenantId, actorUserId, action: 'DISCOUNT_OVERRIDE', percent: 15 }), null);
  assert.strictEqual(verifyApprovalToken(token, { tenantId, actorUserId, action: 'DISCOUNT_OVERRIDE', percent: 20 }), null);

  console.log('saas unit tests passed');
}

main().catch((e) => { console.error(e); process.exit(1); });
