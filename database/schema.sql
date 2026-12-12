-- OmniRetail POS Multi-Tenant PostgreSQL Schema with Full RLS (SRS Sec 3.1, 7.2, NFR-SEC-01)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    business_name VARCHAR(150) NOT NULL,
    retail_vertical VARCHAR(50) NOT NULL CHECK (retail_vertical IN ('ELECTRONICS', 'GAMING', 'APPAREL', 'DEPARTMENT')),
    subscription_tier VARCHAR(30) NOT NULL DEFAULT 'BASIC',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    address TEXT,
    tax_rate_config_json JSONB NOT NULL DEFAULT '{"default": 0.08}',
    is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID REFERENCES branches(id),
    role VARCHAR(30) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'TENANT_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_CLERK')),
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    manager_pin_hash TEXT
);

CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    parent_product_id UUID REFERENCES products(id),
    product_type VARCHAR(20) NOT NULL CHECK (product_type IN ('STANDARD', 'MATRIX', 'SERIALIZED', 'BUNDLE', 'TRADE_IN')),
    sku VARCHAR(80) NOT NULL,
    barcode VARCHAR(80),
    name VARCHAR(200) NOT NULL,
    base_price NUMERIC(12, 2) NOT NULL,
    cost_price NUMERIC(12, 2) NOT NULL,
    aisle_bin_location VARCHAR(100),
    UNIQUE (tenant_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_levels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    product_id UUID NOT NULL REFERENCES products(id),
    qty_on_hand INTEGER NOT NULL DEFAULT 0,
    reorder_threshold INTEGER NOT NULL DEFAULT 5,
    preferred_vendor_id UUID,
    UNIQUE (tenant_id, branch_id, product_id)
);

CREATE TABLE IF NOT EXISTS product_serials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    product_id UUID NOT NULL REFERENCES products(id),
    serial_imei VARCHAR(100) UNIQUE NOT NULL,
    condition VARCHAR(20) NOT NULL CHECK (condition IN ('NEW', 'USED', 'REFURBISHED')),
    status VARCHAR(20) NOT NULL CHECK (status IN ('IN_STOCK', 'SOLD', 'RMA')),
    warranty_expiry DATE
);

CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES branches(id),
    cashier_id UUID NOT NULL REFERENCES users(id),
    customer_id UUID,
    order_state VARCHAR(20) NOT NULL CHECK (order_state IN ('DRAFT', 'PARKED', 'PARTIALLY_PAID', 'COMPLETED', 'RETURNED')),
    subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
    discount_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    tax_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_line_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    serial_id UUID REFERENCES product_serials(id),
    qty INTEGER NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    applied_decorators_json JSONB DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id),
    authorizing_manager_id UUID REFERENCES users(id),
    action_type VARCHAR(50) NOT NULL,
    entity_id UUID,
    payload_snapshot_json JSONB NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ==========================================================
-- ROW-LEVEL SECURITY (RLS) ENFORCEMENT ON ALL TENANT TABLES
-- ==========================================================
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_serials ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['branches', 'users', 'products', 'inventory_levels', 'product_serials', 'orders', 'order_line_items', 'audit_logs']
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = current_setting(''app.current_tenant_id'', true)::UUID)',
            tbl, tbl
        );
    END LOOP;
END $$;
