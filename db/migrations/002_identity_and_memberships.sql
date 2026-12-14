-- ============================================================
-- 002 · Identity: users, tenant memberships, sessions, resets
-- One user account can hold a platform role AND shop memberships.
-- ============================================================

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id   UUID REFERENCES branches(id) ON DELETE SET NULL,
  role        TEXT NOT NULL CHECK (role IN ('TENANT_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_CLERK')),
  permissions TEXT[] NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON tenant_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_memberships_tenant ON tenant_memberships(tenant_id, status);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  jti                 UUID NOT NULL UNIQUE,
  refresh_token_hash  TEXT NOT NULL,
  context             TEXT NOT NULL CHECK (context IN ('PLATFORM', 'TENANT')),
  tenant_id           UUID REFERENCES tenants(id) ON DELETE CASCADE,
  membership_id       UUID REFERENCES tenant_memberships(id) ON DELETE CASCADE,
  user_agent          TEXT,
  ip_address          TEXT,
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  rotated_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON auth_sessions(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_active ON auth_sessions(jti) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_user ON password_reset_tokens(user_id, expires_at DESC);

-- Legacy users created by the duplicate schema are migrated into memberships.
INSERT INTO tenant_memberships (user_id, tenant_id, branch_id, role, permissions, status)
SELECT u.id, u.tenant_id, u.branch_id, u.role, '{}', 'ACTIVE'
FROM users u
WHERE u.tenant_id IS NOT NULL
  AND u.role IN ('TENANT_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_CLERK')
ON CONFLICT (user_id, tenant_id) DO NOTHING;

-- Platform admins keep an explicit platform role independent of any shop.
UPDATE users SET platform_role = 'SUPER_ADMIN'
WHERE platform_role IS NULL
  AND role = 'SUPER_ADMIN';

-- Identity lookups happen before a tenant is known, so identity tables use
-- explicit application-level scoping instead of tenant RLS.
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships DISABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions DISABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens DISABLE ROW LEVEL SECURITY;

-- Prevent duplicate refresh sessions from accumulating forever (cleanup job
-- also runs at startup, this index keeps lookups fast).
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON auth_sessions(expires_at);
