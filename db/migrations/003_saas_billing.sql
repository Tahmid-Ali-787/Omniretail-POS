-- ============================================================
-- 003 · SaaS billing: one plan, two intervals, verified payments
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_settings (
  id                    INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name         TEXT NOT NULL DEFAULT 'OmniRetail',
  support_email         TEXT,
  monthly_price         NUMERIC(12,2) NOT NULL DEFAULT 1999.00,
  annual_price          NUMERIC(12,2) NOT NULL DEFAULT 19999.00,
  currency              TEXT NOT NULL DEFAULT 'BDT',
  grace_period_days     INTEGER NOT NULL DEFAULT 7 CHECK (grace_period_days >= 0),
  trial_days            INTEGER NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
  registration_enabled  BOOLEAN NOT NULL DEFAULT TRUE,
  trials_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS subscriptions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_code             TEXT NOT NULL DEFAULT 'OMNIRETAIL',
  billing_interval      TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (billing_interval IN ('MONTHLY', 'ANNUAL')),
  status                TEXT NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED', 'SUSPENDED')),
  amount                NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency              TEXT NOT NULL DEFAULT 'BDT',
  started_at            TIMESTAMPTZ,
  current_period_start  TIMESTAMPTZ,
  current_period_end    TIMESTAMPTZ,
  trial_ends_at         TIMESTAMPTZ,
  cancelled_at          TIMESTAMPTZ,
  source                TEXT NOT NULL DEFAULT 'SIGNUP',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_tenant ON subscriptions(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status, current_period_end);
-- At most one live subscription per tenant.
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscriptions_live
  ON subscriptions(tenant_id)
  WHERE status IN ('PENDING', 'ACTIVE', 'PAST_DUE');

CREATE TABLE IF NOT EXISTS payments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id   UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  amount            NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  currency          TEXT NOT NULL DEFAULT 'BDT',
  method            TEXT NOT NULL DEFAULT 'MANUAL'
                    CHECK (method IN ('MANUAL', 'BANK', 'SSLCOMMERZ', 'BKASH', 'NAGAD')),
  reference         TEXT NOT NULL,
  payer_note        TEXT,
  status            TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED', 'FAILED')),
  submitted_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  submitted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at       TIMESTAMPTZ,
  rejection_reason  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_tenant ON payments(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_reference ON payments(reference);

CREATE TABLE IF NOT EXISTS billing_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id  UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  payment_id       UUID REFERENCES payments(id) ON DELETE SET NULL,
  event_type       TEXT NOT NULL,
  metadata         JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_billing_events_tenant ON billing_events(tenant_id, created_at DESC);

-- Grandfather the shop that already existed before the SaaS migration.
-- This is NOT a fabricated payment: it is recorded as a legacy migration.
INSERT INTO subscriptions (tenant_id, billing_interval, status, amount, currency,
                           started_at, current_period_start, current_period_end, source)
SELECT t.id, 'ANNUAL', 'ACTIVE', 0, COALESCE(ps.currency, 'BDT'),
       t.created_at, NOW(), NOW() + INTERVAL '1 year', 'LEGACY_MIGRATION'
FROM tenants t
CROSS JOIN LATERAL (SELECT currency FROM platform_settings WHERE id = 1) ps
WHERE NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.tenant_id = t.id)
ON CONFLICT DO NOTHING;

INSERT INTO billing_events (tenant_id, subscription_id, event_type, metadata)
SELECT s.tenant_id, s.id, 'SUBSCRIPTION_MIGRATED',
       jsonb_build_object('source', 'LEGACY_MIGRATION', 'note', 'Existing shop preserved during SaaS migration')
FROM subscriptions s
WHERE s.source = 'LEGACY_MIGRATION'
  AND NOT EXISTS (
    SELECT 1 FROM billing_events e WHERE e.subscription_id = s.id AND e.event_type = 'SUBSCRIPTION_MIGRATED'
  );

CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant ON notifications(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_at);

ALTER TABLE platform_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions DISABLE ROW LEVEL SECURITY;
ALTER TABLE payments DISABLE ROW LEVEL SECURITY;
ALTER TABLE billing_events DISABLE ROW LEVEL SECURITY;
ALTER TABLE notifications DISABLE ROW LEVEL SECURITY;
