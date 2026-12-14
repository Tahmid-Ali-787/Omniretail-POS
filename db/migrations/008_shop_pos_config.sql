-- ============================================================
-- 008 · Per-shop POS configuration (no financial constants in code)
-- ============================================================

ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS warranty_price NUMERIC(12,2) NOT NULL DEFAULT 29.99;
ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS gift_wrap_price NUMERIC(12,2) NOT NULL DEFAULT 4.99;
ALTER TABLE tenant_settings
  ADD COLUMN IF NOT EXISTS cashier_max_discount NUMERIC(5,2) NOT NULL DEFAULT 10.00;

UPDATE tenant_settings SET cashier_max_discount = cashier_discount_limit
WHERE cashier_max_discount <> cashier_discount_limit;
