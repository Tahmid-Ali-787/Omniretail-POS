-- ============================================================
-- 005 · Consolidate the two conflicting RLS policy sets
-- One canonical policy per tenant-scoped table, plus explicit
-- application-level tenant filters in the repositories.
-- ============================================================

DO $$
DECLARE
  tbl TEXT;
  pol RECORD;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'branches', 'products', 'inventory_levels', 'product_serials', 'orders',
    'order_line_items', 'audit_logs', 'customers', 'suppliers',
    'purchase_orders', 'purchase_order_items', 'inventory_movements',
    'promotions', 'tenant_settings', 'order_payments', 'refunds', 'notifications'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);

    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl
        AND (policyname LIKE 'rls_%' OR policyname LIKE 'tenant_isolation_%')
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON %I', pol.policyname, tbl);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY tenant_isolation_canonical ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid)',
      tbl
    );
  END LOOP;
END $$;

-- audit_logs is also written for platform events (tenant_id NULL), so the
-- tenant policy must not reject platform writes when no tenant context is set.
DROP POLICY IF EXISTS tenant_isolation_canonical ON audit_logs;
CREATE POLICY tenant_isolation_canonical ON audit_logs
  USING (
    tenant_id IS NULL AND NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id IS NULL AND NULLIF(current_setting('app.current_tenant_id', true), '') IS NULL
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

-- Note: the local development connection is the PostgreSQL owner which
-- bypasses RLS. The Express layer therefore ALSO scopes every query by the
-- authenticated tenant id. For production, connect with a non-owner,
-- least-privilege role so RLS is enforced as defense in depth.
