-- ============================================================
-- 006 · Platform defaults (configuration, not credentials)
-- ============================================================

INSERT INTO platform_settings (id, platform_name, monthly_price, annual_price, currency)
VALUES (1, 'OmniRetail', 1999.00, 19999.00, 'BDT')
ON CONFLICT (id) DO NOTHING;

-- Preserve the existing tenant's shop name; only normalise operational fields.
UPDATE tenants SET status = 'ACTIVE' WHERE status IS NULL;
UPDATE tenants SET updated_at = NOW() WHERE updated_at IS NULL;

-- Ensure every existing branch has a tax configuration and every existing
-- tenant has settings, without altering existing inventory or sales.
UPDATE branches SET tax_rate_config_json = '{"default": 0.08}'::jsonb
WHERE tax_rate_config_json IS NULL;

INSERT INTO tenant_settings (tenant_id)
SELECT id FROM tenants t WHERE NOT EXISTS (SELECT 1 FROM tenant_settings s WHERE s.tenant_id = t.id)
ON CONFLICT (tenant_id) DO NOTHING;

-- No demo users, passwords, tenants, products or payments are created here.
