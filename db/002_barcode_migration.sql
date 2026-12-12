-- ============================================================
-- OmniRetail POS · Barcode System Migration
-- Run AFTER schema.sql + seed.sql:
--   psql -U postgres -d omniretail_pos -f db/002_barcode_migration.sql
-- ============================================================

-- ── New columns on products ──────────────────────────────────
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode_source TEXT NOT NULL DEFAULT 'NONE';
  -- Values: NONE | INTERNAL | MANUFACTURER | MANUAL
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode_assigned_at TIMESTAMPTZ;

-- ── Barcode sequence table (concurrency-safe per-tenant counter) ──
CREATE TABLE IF NOT EXISTS barcode_sequences (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE UNIQUE,
  last_number BIGINT NOT NULL DEFAULT 0
);

-- ── Unique constraint: no two products in the same tenant share a barcode ──
-- First, drop if re-running
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_products_tenant_barcode'
  ) THEN
    ALTER TABLE products ADD CONSTRAINT uq_products_tenant_barcode
      UNIQUE (tenant_id, barcode);
  END IF;
EXCEPTION WHEN duplicate_table THEN NULL;
END $$;

-- ── Index for fast barcode lookups ───────────────────────────
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode) WHERE barcode IS NOT NULL;

-- ── RLS for barcode_sequences ────────────────────────────────
ALTER TABLE barcode_sequences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rls_barcode_sequences ON barcode_sequences;
CREATE POLICY rls_barcode_sequences ON barcode_sequences
  USING (tenant_id::text = current_setting('app.current_tenant_id', true));

-- ── Seed barcode sequence for the demo tenant ────────────────
INSERT INTO barcode_sequences (tenant_id, last_number)
VALUES ('11111111-1111-1111-1111-111111111111', 0)
ON CONFLICT (tenant_id) DO NOTHING;

-- ── Generate internal barcodes for existing products that have none ──
-- This is idempotent: only products with NULL barcode get a new one
DO $$
DECLARE
  _tenant_id UUID := '11111111-1111-1111-1111-111111111111';
  _product   RECORD;
  _next_num  BIGINT;
BEGIN
  -- Set RLS context
  PERFORM set_config('app.current_tenant_id', _tenant_id::text, true);

  FOR _product IN
    SELECT id FROM products
    WHERE tenant_id = _tenant_id AND (barcode IS NULL OR barcode = '')
    ORDER BY created_at ASC
  LOOP
    -- Atomic increment
    UPDATE barcode_sequences
    SET last_number = last_number + 1
    WHERE tenant_id = _tenant_id
    RETURNING last_number INTO _next_num;

    UPDATE products
    SET barcode = 'POS' || LPAD(_next_num::text, 9, '0'),
        barcode_source = 'INTERNAL',
        barcode_assigned_at = NOW()
    WHERE id = _product.id;
  END LOOP;
END $$;
