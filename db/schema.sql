-- ============================================================
-- OmniRetail POS · Multi-Tenant SaaS Schema
-- PostgreSQL 15+
-- Run with: psql -U postgres -d omniretail_pos -f db/schema.sql
-- ============================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Tenants & Branches ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS tenants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  vertical    TEXT NOT NULL DEFAULT 'GENERAL',
  tier        TEXT NOT NULL DEFAULT 'STARTER',  -- STARTER | PRO | ENTERPRISE
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branches (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Products & Inventory ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sku               TEXT NOT NULL,
  barcode           TEXT,
  name              TEXT NOT NULL,
  product_type      TEXT NOT NULL DEFAULT 'STANDARD',  -- STANDARD|MATRIX|SERIALIZED|BUNDLE|TRADE_IN
  base_price        NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost_price        NUMERIC(12,2) NOT NULL DEFAULT 0,
  category          TEXT NOT NULL DEFAULT 'General',
  icon_emoji        TEXT DEFAULT '📦',
  aisle_bin_location TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_levels (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id        UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  branch_id         UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  qty_on_hand       INT NOT NULL DEFAULT 0,
  reorder_threshold INT NOT NULL DEFAULT 5,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, branch_id)
);

CREATE TABLE IF NOT EXISTS product_serials (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  serial_imei     TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'IN_STOCK',  -- IN_STOCK|SOLD|RETURNED
  warranty_expiry DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Orders ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id       UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  cashier_id      UUID,
  customer_id     UUID,
  order_state     TEXT NOT NULL DEFAULT 'DRAFT',
  payment_method  TEXT NOT NULL DEFAULT 'CARD',
  customer_tier   TEXT NOT NULL DEFAULT 'STANDARD',
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_total  NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_total       NUMERIC(12,2) NOT NULL DEFAULT 0,
  grand_total     NUMERIC(12,2) NOT NULL DEFAULT 0,
  receipt_text    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_line_items (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id                UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id              UUID,
  sku                     TEXT,
  product_name            TEXT,
  qty                     INT NOT NULL DEFAULT 1,
  unit_price              NUMERIC(12,2) NOT NULL DEFAULT 0,
  applied_decorators_json JSONB DEFAULT '[]'
);

-- ── Audit Logs ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id                  UUID,
  authorizing_manager_id   UUID,
  action_type              TEXT NOT NULL,
  entity_id                UUID,
  payload_snapshot_json    JSONB DEFAULT '{}',
  timestamp                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── Indexes ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_products_tenant      ON products(tenant_id);
CREATE INDEX IF NOT EXISTS idx_products_sku         ON products(tenant_id, sku);
CREATE INDEX IF NOT EXISTS idx_inv_branch           ON inventory_levels(branch_id);
CREATE INDEX IF NOT EXISTS idx_inv_product_branch   ON inventory_levels(product_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_orders_tenant        ON orders(tenant_id);
CREATE INDEX IF NOT EXISTS idx_orders_branch        ON orders(tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_orders_created       ON orders(tenant_id, branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order    ON order_line_items(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_tenant         ON audit_logs(tenant_id, timestamp DESC);

-- ── Row-Level Security (Multi-Tenant Isolation) ───────────────
ALTER TABLE products          ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_levels  ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_serials   ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders            ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_line_items  ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs        ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if re-running
DROP POLICY IF EXISTS rls_products         ON products;
DROP POLICY IF EXISTS rls_inventory_levels ON inventory_levels;
DROP POLICY IF EXISTS rls_product_serials  ON product_serials;
DROP POLICY IF EXISTS rls_orders           ON orders;
DROP POLICY IF EXISTS rls_order_items      ON order_line_items;
DROP POLICY IF EXISTS rls_audit_logs       ON audit_logs;

-- Each tenant only sees their own rows via app.current_tenant_id
CREATE POLICY rls_products         ON products         USING (tenant_id::text = current_setting('app.current_tenant_id', true));
CREATE POLICY rls_inventory_levels ON inventory_levels USING (tenant_id::text = current_setting('app.current_tenant_id', true));
CREATE POLICY rls_product_serials  ON product_serials  USING (tenant_id::text = current_setting('app.current_tenant_id', true));
CREATE POLICY rls_orders           ON orders           USING (tenant_id::text = current_setting('app.current_tenant_id', true));
CREATE POLICY rls_order_items      ON order_line_items USING (tenant_id::text = current_setting('app.current_tenant_id', true));
CREATE POLICY rls_audit_logs       ON audit_logs       USING (tenant_id::text = current_setting('app.current_tenant_id', true));
