-- ============================================================
-- 007 · Operational policy values (configurable, not hardcoded)
-- ============================================================

ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS cashier_discount_limit NUMERIC(5,2) NOT NULL DEFAULT 10.00;
ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS manager_discount_limit NUMERIC(5,2) NOT NULL DEFAULT 100.00;
ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'BDT';
ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS low_stock_alerts BOOLEAN NOT NULL DEFAULT TRUE;

-- Marketing content stays inside the platform, fully editable by admins.
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS support_phone TEXT;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS company_address TEXT;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE;

-- The POS needs to look up orders by id quickly per tenant.
CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_tenant ON order_line_items(tenant_id, order_id);
CREATE INDEX IF NOT EXISTS idx_inventory_levels_tenant_branch ON inventory_levels(tenant_id, branch_id);
