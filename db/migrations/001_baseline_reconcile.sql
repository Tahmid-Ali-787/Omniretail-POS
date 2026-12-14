-- ============================================================
-- 001 — Reconcile the live schema (db/schema.sql) with the
-- legacy duplicate (database/schema.sql) WITHOUT losing data.
-- Additive / idempotent only.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -- Tenants ----------------------------------------------------------------
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS owner_email TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Existing databases may have been created by either schema.
-- The SaaS model has one plan, so the legacy tier becomes informational only.
UPDATE tenants SET tier = 'OMNIRETAIL' WHERE tier IN ('STARTER', 'BASIC', 'PRO', 'ENTERPRISE');
UPDATE tenants SET slug = LOWER(REGEXP_REPLACE(name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || LEFT(id::text, 8)
WHERE slug IS NULL;

-- -- Branches ---------------------------------------------------------------
ALTER TABLE branches ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS tax_rate_config_json JSONB NOT NULL DEFAULT '{"default": 0.08}'::jsonb;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE branches ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- -- Products ---------------------------------------------------------------
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode_source TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode_assigned_at TIMESTAMPTZ;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE products SET barcode_assigned_at = COALESCE(barcode_assigned_at, created_at, NOW())
WHERE barcode IS NOT NULL AND barcode_assigned_at IS NULL;

-- Duplicate barcodes inside one tenant are unsafe for scanning. Keep the
-- oldest assignment and clear later duplicates (data is NOT deleted).
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, barcode ORDER BY created_at, id) AS rn
  FROM products
  WHERE barcode IS NOT NULL AND barcode <> ''
)
UPDATE products p
SET barcode = NULL, barcode_source = 'NONE', barcode_assigned_at = NULL
FROM ranked r
WHERE p.id = r.id AND r.rn > 1;

-- -- Inventory --------------------------------------------------------------
ALTER TABLE inventory_levels ADD COLUMN IF NOT EXISTS preferred_vendor_id UUID;
ALTER TABLE inventory_levels ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- -- Orders / line items ----------------------------------------------------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tax_rate NUMERIC(6,4) NOT NULL DEFAULT 0.08;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cashier_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_reason TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE order_line_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE order_line_items ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE order_line_items ADD COLUMN IF NOT EXISTS line_total NUMERIC(12,2) NOT NULL DEFAULT 0;

-- -- Users (legacy table created by database/schema.sql) --------------------
-- Fresh DBs created from db/schema.sql may not have users yet.
CREATE TABLE IF NOT EXISTS users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id        UUID REFERENCES branches(id),
  role             VARCHAR(30),
  email            VARCHAR(150) NOT NULL UNIQUE,
  password_hash    TEXT NOT NULL,
  manager_pin_hash TEXT,
  full_name        TEXT,
  status           TEXT NOT NULL DEFAULT 'ACTIVE',
  platform_role    TEXT,
  last_login_at    TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE users ADD COLUMN IF NOT EXISTS platform_role TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE users ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE users ALTER COLUMN role DROP NOT NULL;
UPDATE users SET full_name = COALESCE(full_name, SPLIT_PART(email, '@', 1)) WHERE full_name IS NULL;
UPDATE users SET platform_role = 'SUPER_ADMIN' WHERE role = 'SUPER_ADMIN' AND platform_role IS NULL;

-- -- Audit log (platform events have no tenant) -----------------------------
ALTER TABLE audit_logs ALTER COLUMN tenant_id DROP NOT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_email TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS context TEXT;

-- -- Constraints / indexes --------------------------------------------------
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_products_tenant_barcode') THEN
    ALTER TABLE products ADD CONSTRAINT uq_products_tenant_barcode UNIQUE (tenant_id, barcode);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_active ON products(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(status);
CREATE INDEX IF NOT EXISTS idx_branches_tenant_active ON branches(tenant_id, is_active);
