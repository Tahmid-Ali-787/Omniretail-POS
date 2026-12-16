-- 010: shop join code + pending staff membership approvals
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS shop_code TEXT;

UPDATE tenants
SET shop_code = UPPER('SHOP-' || SUBSTRING(REPLACE(id::text,'-','') FROM 1 FOR 8))
WHERE shop_code IS NULL OR BTRIM(shop_code) = '';

ALTER TABLE tenants ALTER COLUMN shop_code SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tenants_shop_code') THEN
    ALTER TABLE tenants ADD CONSTRAINT uq_tenants_shop_code UNIQUE (shop_code);
  END IF;
END $$;

-- Allow pending/rejected join requests (replace any existing status CHECK on tenant_memberships)
DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c
  FROM pg_constraint
  WHERE conrelid = 'tenant_memberships'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%'
  LIMIT 1;
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE tenant_memberships DROP CONSTRAINT %I', c);
  END IF;
END $$;
ALTER TABLE tenant_memberships ADD CONSTRAINT tenant_memberships_status_check
  CHECK (status IN ('ACTIVE', 'SUSPENDED', 'PENDING', 'REJECTED'));

CREATE INDEX IF NOT EXISTS idx_memberships_pending ON tenant_memberships(tenant_id, status) WHERE status='PENDING';
