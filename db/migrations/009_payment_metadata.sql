-- ============================================================
-- 009 · Payment intent metadata (manual verification workflow)
-- ============================================================

ALTER TABLE payments ADD COLUMN IF NOT EXISTS billing_interval TEXT
  CHECK (billing_interval IN ('MONTHLY', 'ANNUAL'));
ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_payload JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_payments_tenant_status ON payments(tenant_id, status, created_at DESC);
