/**
 * One-time, idempotent platform bootstrap.
 *
 *   PLATFORM_ADMIN_EMAIL=... \
 *   PLATFORM_ADMIN_PASSWORD=... \
 *   PLATFORM_ADMIN_NAME="..." \
 *   OWNER_TENANT_ID=<existing tenant uuid> \
 *   npx ts-node scripts/bootstrap.ts
 *
 * It never guesses an identity and never creates demo shops or payments.
 * Re-running is safe: the platform role and owner membership are upserted.
 * Set BOOTSTRAP_RESET_PASSWORD=true to rotate the administrator password.
 */
import { dbPool, isUuid, withPlatformTransaction } from '../src/infrastructure/db/pool';
import { PasswordService } from '../src/infrastructure/security/PasswordService';
import { runMigrations } from '../src/infrastructure/db/migrate';

async function main() {
  const email = String(process.env.PLATFORM_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.PLATFORM_ADMIN_PASSWORD || '');
  const name = String(process.env.PLATFORM_ADMIN_NAME || 'Platform Administrator').trim();
  const ownerTenantId = String(process.env.OWNER_TENANT_ID || '').trim();
  const resetPassword = process.env.BOOTSTRAP_RESET_PASSWORD === 'true';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('PLATFORM_ADMIN_EMAIL must be a valid email address.');
  }
  const passwordError = PasswordService.validate(password);
  if (passwordError) throw new Error(`PLATFORM_ADMIN_PASSWORD: ${passwordError}`);

  await runMigrations(dbPool);

  const passwordHash = await PasswordService.hash(password);

  const result = await withPlatformTransaction(async (client) => {
    const settings = await client.query('SELECT id FROM platform_settings WHERE id=1');
    if (!settings.rows[0]) {
      await client.query(
        `INSERT INTO platform_settings (id, platform_name, monthly_price, annual_price, currency)
         VALUES (1,'OmniRetail',1999.00,19999.00,'BDT')
         ON CONFLICT (id) DO NOTHING`
      );
    }

    let user = (await client.query(
      `SELECT id, platform_role, tenant_id FROM users WHERE LOWER(email)=LOWER($1) LIMIT 1`,
      [email]
    )).rows[0];

    if (!user) {
      user = (await client.query(
        `INSERT INTO users (email, password_hash, full_name, status, platform_role)
         VALUES ($1,$2,$3,'ACTIVE','SUPER_ADMIN')
         RETURNING id, platform_role`,
        [email, passwordHash, name]
      )).rows[0];
      console.log(`[bootstrap] created platform administrator ${email}`);
    } else {
      await client.query(
        `UPDATE users SET platform_role='SUPER_ADMIN', full_name=COALESCE(NULLIF($1,''), full_name),
                          status='ACTIVE', updated_at=NOW()
         WHERE id=$2`,
        [name, user.id]
      );
      if (resetPassword) {
        await client.query(
          'UPDATE users SET password_hash=$1, updated_at=NOW() WHERE id=$2',
          [passwordHash, user.id]
        );
        await client.query(
          'UPDATE auth_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL',
          [user.id]
        );
        console.log('[bootstrap] rotated administrator password and revoked existing sessions');
      }
      console.log(`[bootstrap] platform administrator already exists: ${email}`);
    }

    if (!ownerTenantId) {
      console.warn('[bootstrap] OWNER_TENANT_ID not set — no shop-owner membership was created.');
      return { userId: user.id, ownerTenantId: null as string | null };
    }
    if (!isUuid(ownerTenantId)) throw new Error('OWNER_TENANT_ID must be a tenant UUID.');

    const tenant = await client.query(
      'SELECT id, name FROM tenants WHERE id=$1',
      [ownerTenantId]
    );
    if (!tenant.rows[0]) throw new Error('OWNER_TENANT_ID does not match an existing tenant.');
    const branch = await client.query(
      `SELECT id FROM branches WHERE tenant_id=$1 ORDER BY created_at ASC LIMIT 1`,
      [ownerTenantId]
    );
    const branchId = branch.rows[0]?.id || null;

    await client.query(
      `INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
       VALUES ($1,$2,$3,'TENANT_OWNER','{}','ACTIVE')
       ON CONFLICT (user_id, tenant_id)
       DO UPDATE SET role='TENANT_OWNER', branch_id=COALESCE(tenant_memberships.branch_id, EXCLUDED.branch_id),
                     status='ACTIVE', updated_at=NOW()`,
      [user.id, ownerTenantId, branchId]
    );
    // Only backfill the legacy single-tenant columns when they are empty so an
    // existing shop user is never silently re-pointed at another tenant.
    await client.query(
      `UPDATE users SET tenant_id=$1, branch_id=COALESCE(branch_id,$2), role='TENANT_OWNER', updated_at=NOW()
       WHERE id=$3 AND (tenant_id IS NULL OR tenant_id=$1)`,
      [ownerTenantId, branchId, user.id]
    );
    console.log(`[bootstrap] ${email} is now TENANT_OWNER of "${tenant.rows[0].name}" (${ownerTenantId}).`);
    return { userId: user.id, ownerTenantId };
  });

  console.log('[bootstrap] complete:', JSON.stringify({ userId: result.userId, ownerTenantId: result.ownerTenantId }));
  console.log('[bootstrap] sign in at /login and use the context switcher to move between platform and shop.');
}

main()
  .then(() => dbPool.end())
  .catch(async (err) => {
    console.error('[bootstrap] failed:', err.message);
    await dbPool.end().catch(() => undefined);
    process.exit(1);
  });
