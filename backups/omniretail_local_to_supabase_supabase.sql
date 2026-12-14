--
-- PostgreSQL database dump
--


-- Dumped from database version 16.16
-- Dumped by pg_dump version 17.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    user_id uuid,
    authorizing_manager_id uuid,
    action_type text NOT NULL,
    entity_id uuid,
    payload_snapshot_json jsonb DEFAULT '{}'::jsonb,
    "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
    actor_email text,
    ip_address text,
    user_agent text,
    context text
);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN tenant_id SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN user_id SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN authorizing_manager_id SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN action_type SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN entity_id SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN payload_snapshot_json SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN "timestamp" SET (pg_attver=28013176);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN actor_email SET (pg_attver=28772152);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN ip_address SET (pg_attver=28780928);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN user_agent SET (pg_attver=28790976);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN context SET (pg_attver=28791416);


--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    jti uuid NOT NULL,
    refresh_token_hash text NOT NULL,
    context text NOT NULL,
    tenant_id uuid,
    membership_id uuid,
    user_agent text,
    ip_address text,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    rotated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT auth_sessions_context_check CHECK ((context = ANY (ARRAY['PLATFORM'::text, 'TENANT'::text])))
);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN id SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN user_id SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN jti SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN refresh_token_hash SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN context SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN tenant_id SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN membership_id SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN user_agent SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN ip_address SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN expires_at SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN revoked_at SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN rotated_at SET (pg_attver=28878872);
ALTER TABLE ONLY public.auth_sessions ALTER COLUMN created_at SET (pg_attver=28878872);


--
-- Name: barcode_sequences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.barcode_sequences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    last_number bigint DEFAULT 0 NOT NULL
);
ALTER TABLE ONLY public.barcode_sequences ALTER COLUMN id SET (pg_attver=28287768);
ALTER TABLE ONLY public.barcode_sequences ALTER COLUMN tenant_id SET (pg_attver=28287768);
ALTER TABLE ONLY public.barcode_sequences ALTER COLUMN last_number SET (pg_attver=28287768);


--
-- Name: billing_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.billing_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    subscription_id uuid,
    payment_id uuid,
    event_type text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    actor_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.billing_events ALTER COLUMN id SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN tenant_id SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN subscription_id SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN payment_id SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN event_type SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN metadata SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN actor_user_id SET (pg_attver=29089272);
ALTER TABLE ONLY public.billing_events ALTER COLUMN created_at SET (pg_attver=29089272);


--
-- Name: branches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.branches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    address text,
    tax_rate_config_json jsonb DEFAULT '{"default": 0.08}'::jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.branches ALTER COLUMN id SET (pg_attver=27817712);
ALTER TABLE ONLY public.branches ALTER COLUMN tenant_id SET (pg_attver=27817712);
ALTER TABLE ONLY public.branches ALTER COLUMN name SET (pg_attver=27817712);
ALTER TABLE ONLY public.branches ALTER COLUMN created_at SET (pg_attver=27817712);
ALTER TABLE ONLY public.branches ALTER COLUMN address SET (pg_attver=28699904);
ALTER TABLE ONLY public.branches ALTER COLUMN tax_rate_config_json SET (pg_attver=28707328);
ALTER TABLE ONLY public.branches ALTER COLUMN is_active SET (pg_attver=28708720);
ALTER TABLE ONLY public.branches ALTER COLUMN updated_at SET (pg_attver=28709984);


--
-- Name: contact_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contact_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    company text,
    message text NOT NULL,
    status text DEFAULT 'NEW'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN id SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN name SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN email SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN company SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN message SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN status SET (pg_attver=29453632);
ALTER TABLE ONLY public.contact_messages ALTER COLUMN created_at SET (pg_attver=29453632);


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    tier text DEFAULT 'STANDARD'::text NOT NULL,
    wallet_balance numeric(12,2) DEFAULT 0 NOT NULL,
    loyalty_points integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customers_tier_check CHECK ((tier = ANY (ARRAY['STANDARD'::text, 'VIP'::text, 'EMPLOYEE'::text, 'WHOLESALE'::text])))
);
ALTER TABLE ONLY public.customers ALTER COLUMN id SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN tenant_id SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN name SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN phone SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN email SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN tier SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN wallet_balance SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN loyalty_points SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN is_active SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN created_at SET (pg_attver=29176080);
ALTER TABLE ONLY public.customers ALTER COLUMN updated_at SET (pg_attver=29176080);


--
-- Name: inventory_levels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_levels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    product_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    qty_on_hand integer DEFAULT 0 NOT NULL,
    reorder_threshold integer DEFAULT 5 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    preferred_vendor_id uuid
);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN id SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN tenant_id SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN product_id SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN branch_id SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN qty_on_hand SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN reorder_threshold SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN updated_at SET (pg_attver=27875472);
ALTER TABLE ONLY public.inventory_levels ALTER COLUMN preferred_vendor_id SET (pg_attver=28720680);


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_delta integer NOT NULL,
    reason text NOT NULL,
    reference_id uuid,
    user_id uuid,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_movements_reason_check CHECK ((reason = ANY (ARRAY['SALE'::text, 'RESTOCK'::text, 'TRANSFER_IN'::text, 'TRANSFER_OUT'::text, 'ADJUSTMENT'::text, 'RETURN'::text, 'PURCHASE'::text])))
);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN tenant_id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN branch_id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN product_id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN qty_delta SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN reason SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN reference_id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN user_id SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN note SET (pg_attver=29324920);
ALTER TABLE ONLY public.inventory_movements ALTER COLUMN created_at SET (pg_attver=29324920);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid,
    user_id uuid,
    type text NOT NULL,
    title text NOT NULL,
    body text,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.notifications ALTER COLUMN id SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN tenant_id SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN user_id SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN type SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN title SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN body SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN read_at SET (pg_attver=29126728);
ALTER TABLE ONLY public.notifications ALTER COLUMN created_at SET (pg_attver=29126728);


--
-- Name: order_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_line_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    order_id uuid NOT NULL,
    product_id uuid,
    sku text,
    product_name text,
    qty integer DEFAULT 1 NOT NULL,
    unit_price numeric(12,2) DEFAULT 0 NOT NULL,
    applied_decorators_json jsonb DEFAULT '[]'::jsonb,
    cost_price numeric(12,2) DEFAULT 0 NOT NULL,
    discount_amount numeric(12,2) DEFAULT 0 NOT NULL,
    line_total numeric(12,2) DEFAULT 0 NOT NULL
);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN id SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN tenant_id SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN order_id SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN product_id SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN sku SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN product_name SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN qty SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN unit_price SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN applied_decorators_json SET (pg_attver=27980928);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN cost_price SET (pg_attver=28727200);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN discount_amount SET (pg_attver=28729320);
ALTER TABLE ONLY public.order_line_items ALTER COLUMN line_total SET (pg_attver=28739344);


--
-- Name: order_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    order_id uuid NOT NULL,
    method text NOT NULL,
    amount numeric(12,2) NOT NULL,
    reference text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_payments_amount_check CHECK ((amount >= (0)::numeric))
);
ALTER TABLE ONLY public.order_payments ALTER COLUMN id SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN tenant_id SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN order_id SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN method SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN amount SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN reference SET (pg_attver=29417184);
ALTER TABLE ONLY public.order_payments ALTER COLUMN created_at SET (pg_attver=29417184);


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    cashier_id uuid,
    customer_id uuid,
    order_state text DEFAULT 'DRAFT'::text NOT NULL,
    payment_method text DEFAULT 'CARD'::text NOT NULL,
    customer_tier text DEFAULT 'STANDARD'::text NOT NULL,
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    discount_total numeric(12,2) DEFAULT 0 NOT NULL,
    tax_total numeric(12,2) DEFAULT 0 NOT NULL,
    grand_total numeric(12,2) DEFAULT 0 NOT NULL,
    receipt_text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    idempotency_key text,
    tax_rate numeric(6,4) DEFAULT 0.08 NOT NULL,
    cashier_name text,
    notes text,
    refunded_at timestamp with time zone,
    refund_reason text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.orders ALTER COLUMN id SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN tenant_id SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN branch_id SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN cashier_id SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN customer_id SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN order_state SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN payment_method SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN customer_tier SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN subtotal SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN discount_total SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN tax_total SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN grand_total SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN receipt_text SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN created_at SET (pg_attver=27944896);
ALTER TABLE ONLY public.orders ALTER COLUMN idempotency_key SET (pg_attver=28721608);
ALTER TABLE ONLY public.orders ALTER COLUMN tax_rate SET (pg_attver=28722528);
ALTER TABLE ONLY public.orders ALTER COLUMN cashier_name SET (pg_attver=28724104);
ALTER TABLE ONLY public.orders ALTER COLUMN notes SET (pg_attver=28724552);
ALTER TABLE ONLY public.orders ALTER COLUMN refunded_at SET (pg_attver=28724992);
ALTER TABLE ONLY public.orders ALTER COLUMN refund_reason SET (pg_attver=28725432);
ALTER TABLE ONLY public.orders ALTER COLUMN updated_at SET (pg_attver=28725880);


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN id SET (pg_attver=28917728);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN user_id SET (pg_attver=28917728);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN token_hash SET (pg_attver=28917728);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN expires_at SET (pg_attver=28917728);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN used_at SET (pg_attver=28917728);
ALTER TABLE ONLY public.password_reset_tokens ALTER COLUMN created_at SET (pg_attver=28917728);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    subscription_id uuid,
    amount numeric(12,2) NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    method text DEFAULT 'MANUAL'::text NOT NULL,
    reference text NOT NULL,
    payer_note text,
    status text DEFAULT 'PENDING'::text NOT NULL,
    submitted_by uuid,
    verified_by uuid,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    verified_at timestamp with time zone,
    rejection_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    billing_interval text,
    provider_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT payments_amount_check CHECK ((amount >= (0)::numeric)),
    CONSTRAINT payments_billing_interval_check CHECK ((billing_interval = ANY (ARRAY['MONTHLY'::text, 'ANNUAL'::text]))),
    CONSTRAINT payments_method_check CHECK ((method = ANY (ARRAY['MANUAL'::text, 'BANK'::text, 'SSLCOMMERZ'::text, 'BKASH'::text, 'NAGAD'::text]))),
    CONSTRAINT payments_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'VERIFIED'::text, 'REJECTED'::text, 'FAILED'::text])))
);
ALTER TABLE ONLY public.payments ALTER COLUMN id SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN tenant_id SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN subscription_id SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN amount SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN currency SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN method SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN reference SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN payer_note SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN status SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN submitted_by SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN verified_by SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN submitted_at SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN verified_at SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN rejection_reason SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN created_at SET (pg_attver=29037496);
ALTER TABLE ONLY public.payments ALTER COLUMN billing_interval SET (pg_attver=29940536);
ALTER TABLE ONLY public.payments ALTER COLUMN provider_payload SET (pg_attver=29994048);
ALTER TABLE ONLY public.payments ALTER COLUMN updated_at SET (pg_attver=29995336);


--
-- Name: platform_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.platform_settings (
    id integer DEFAULT 1 NOT NULL,
    platform_name text DEFAULT 'OmniRetail'::text NOT NULL,
    support_email text,
    monthly_price numeric(12,2) DEFAULT 1999.00 NOT NULL,
    annual_price numeric(12,2) DEFAULT 19999.00 NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    grace_period_days integer DEFAULT 7 NOT NULL,
    trial_days integer DEFAULT 14 NOT NULL,
    registration_enabled boolean DEFAULT true NOT NULL,
    trials_enabled boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    support_phone text,
    company_address text,
    maintenance_mode boolean DEFAULT false NOT NULL,
    CONSTRAINT platform_settings_grace_period_days_check CHECK ((grace_period_days >= 0)),
    CONSTRAINT platform_settings_id_check CHECK ((id = 1)),
    CONSTRAINT platform_settings_trial_days_check CHECK ((trial_days >= 0))
);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN id SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN platform_name SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN support_email SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN monthly_price SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN annual_price SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN currency SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN grace_period_days SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN trial_days SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN registration_enabled SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN trials_enabled SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN updated_at SET (pg_attver=28964384);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN support_phone SET (pg_attver=29613216);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN company_address SET (pg_attver=29613664);
ALTER TABLE ONLY public.platform_settings ALTER COLUMN maintenance_mode SET (pg_attver=29614136);


--
-- Name: product_serials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_serials (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    product_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    serial_imei text NOT NULL,
    status text DEFAULT 'IN_STOCK'::text NOT NULL,
    warranty_expiry date,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.product_serials ALTER COLUMN id SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN tenant_id SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN product_id SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN branch_id SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN serial_imei SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN status SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN warranty_expiry SET (pg_attver=27907648);
ALTER TABLE ONLY public.product_serials ALTER COLUMN created_at SET (pg_attver=27907648);


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    sku text NOT NULL,
    barcode text,
    name text NOT NULL,
    product_type text DEFAULT 'STANDARD'::text NOT NULL,
    base_price numeric(12,2) DEFAULT 0 NOT NULL,
    cost_price numeric(12,2) DEFAULT 0 NOT NULL,
    category text DEFAULT 'General'::text NOT NULL,
    icon_emoji text DEFAULT '📦'::text,
    aisle_bin_location text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    barcode_source text DEFAULT 'NONE'::text NOT NULL,
    barcode_assigned_at timestamp with time zone,
    image_url text,
    is_active boolean DEFAULT true NOT NULL,
    deleted_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.products ALTER COLUMN id SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN tenant_id SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN sku SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN barcode SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN name SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN product_type SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN base_price SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN cost_price SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN category SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN icon_emoji SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN aisle_bin_location SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN created_at SET (pg_attver=27842072);
ALTER TABLE ONLY public.products ALTER COLUMN barcode_source SET (pg_attver=28188776);
ALTER TABLE ONLY public.products ALTER COLUMN barcode_assigned_at SET (pg_attver=28232224);
ALTER TABLE ONLY public.products ALTER COLUMN image_url SET (pg_attver=28711304);
ALTER TABLE ONLY public.products ALTER COLUMN is_active SET (pg_attver=28717656);
ALTER TABLE ONLY public.products ALTER COLUMN deleted_at SET (pg_attver=28718920);
ALTER TABLE ONLY public.products ALTER COLUMN updated_at SET (pg_attver=28719360);


--
-- Name: promotions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    type text DEFAULT 'PERCENTAGE'::text NOT NULL,
    value numeric(12,2) DEFAULT 0 NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.promotions ALTER COLUMN id SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN tenant_id SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN name SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN type SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN value SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN starts_at SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN ends_at SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN is_active SET (pg_attver=29365784);
ALTER TABLE ONLY public.promotions ALTER COLUMN created_at SET (pg_attver=29365784);


--
-- Name: purchase_order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    purchase_order_id uuid NOT NULL,
    product_id uuid NOT NULL,
    qty_ordered integer NOT NULL,
    qty_received integer DEFAULT 0 NOT NULL,
    unit_cost numeric(12,2) DEFAULT 0 NOT NULL,
    CONSTRAINT purchase_order_items_qty_ordered_check CHECK ((qty_ordered > 0)),
    CONSTRAINT purchase_order_items_qty_received_check CHECK ((qty_received >= 0))
);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN id SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN tenant_id SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN purchase_order_id SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN product_id SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN qty_ordered SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN qty_received SET (pg_attver=29297240);
ALTER TABLE ONLY public.purchase_order_items ALTER COLUMN unit_cost SET (pg_attver=29297240);


--
-- Name: purchase_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.purchase_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    supplier_id uuid,
    po_number text NOT NULL,
    status text DEFAULT 'DRAFT'::text NOT NULL,
    total numeric(12,2) DEFAULT 0 NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    received_at timestamp with time zone,
    CONSTRAINT purchase_orders_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING'::text, 'APPROVED'::text, 'RECEIVED'::text, 'CANCELLED'::text])))
);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN id SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN tenant_id SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN branch_id SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN supplier_id SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN po_number SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN status SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN total SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN notes SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN created_by SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN created_at SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN updated_at SET (pg_attver=29248496);
ALTER TABLE ONLY public.purchase_orders ALTER COLUMN received_at SET (pg_attver=29248496);


--
-- Name: refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    order_id uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    reason text NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT refunds_amount_check CHECK ((amount >= (0)::numeric))
);
ALTER TABLE ONLY public.refunds ALTER COLUMN id SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN tenant_id SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN order_id SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN amount SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN reason SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN created_by SET (pg_attver=29472424);
ALTER TABLE ONLY public.refunds ALTER COLUMN created_at SET (pg_attver=29472424);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    filename text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.schema_migrations ALTER COLUMN filename SET (pg_attver=28582864);
ALTER TABLE ONLY public.schema_migrations ALTER COLUMN applied_at SET (pg_attver=28582864);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_code text DEFAULT 'OMNIRETAIL'::text NOT NULL,
    billing_interval text DEFAULT 'MONTHLY'::text NOT NULL,
    status text DEFAULT 'PENDING'::text NOT NULL,
    amount numeric(12,2) DEFAULT 0 NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    started_at timestamp with time zone,
    current_period_start timestamp with time zone,
    current_period_end timestamp with time zone,
    trial_ends_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    source text DEFAULT 'SIGNUP'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscriptions_billing_interval_check CHECK ((billing_interval = ANY (ARRAY['MONTHLY'::text, 'ANNUAL'::text]))),
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['PENDING'::text, 'ACTIVE'::text, 'PAST_DUE'::text, 'EXPIRED'::text, 'CANCELLED'::text, 'SUSPENDED'::text])))
);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN id SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN tenant_id SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN plan_code SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN billing_interval SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN status SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN amount SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN currency SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN started_at SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN current_period_start SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN current_period_end SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN trial_ends_at SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN cancelled_at SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN source SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN created_at SET (pg_attver=28995560);
ALTER TABLE ONLY public.subscriptions ALTER COLUMN updated_at SET (pg_attver=28995560);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    contact_name text,
    phone text,
    email text,
    address text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.suppliers ALTER COLUMN id SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN tenant_id SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN name SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN contact_name SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN phone SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN email SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN address SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN is_active SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN created_at SET (pg_attver=29219816);
ALTER TABLE ONLY public.suppliers ALTER COLUMN updated_at SET (pg_attver=29219816);


--
-- Name: tenant_memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    branch_id uuid,
    role text NOT NULL,
    permissions text[] DEFAULT '{}'::text[] NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenant_memberships_role_check CHECK ((role = ANY (ARRAY['TENANT_OWNER'::text, 'STORE_MANAGER'::text, 'CASHIER'::text, 'INVENTORY_CLERK'::text]))),
    CONSTRAINT tenant_memberships_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'SUSPENDED'::text])))
);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN id SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN user_id SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN tenant_id SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN branch_id SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN role SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN permissions SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN status SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN created_at SET (pg_attver=28818016);
ALTER TABLE ONLY public.tenant_memberships ALTER COLUMN updated_at SET (pg_attver=28818016);


--
-- Name: tenant_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenant_settings (
    tenant_id uuid NOT NULL,
    receipt_footer text DEFAULT 'Thank you for your business!'::text NOT NULL,
    tax_rate numeric(6,4) DEFAULT 0.08 NOT NULL,
    low_stock_threshold integer DEFAULT 5 NOT NULL,
    invoice_prefix text DEFAULT 'INV'::text NOT NULL,
    timezone text DEFAULT 'Asia/Dhaka'::text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cashier_discount_limit numeric(5,2) DEFAULT 10.00 NOT NULL,
    manager_discount_limit numeric(5,2) DEFAULT 100.00 NOT NULL,
    currency text DEFAULT 'BDT'::text NOT NULL,
    low_stock_alerts boolean DEFAULT true NOT NULL,
    warranty_price numeric(12,2) DEFAULT 29.99 NOT NULL,
    gift_wrap_price numeric(12,2) DEFAULT 4.99 NOT NULL,
    cashier_max_discount numeric(5,2) DEFAULT 10.00 NOT NULL
);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN tenant_id SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN receipt_footer SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN tax_rate SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN low_stock_threshold SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN invoice_prefix SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN timezone SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN updated_at SET (pg_attver=29388488);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN cashier_discount_limit SET (pg_attver=29607368);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN manager_discount_limit SET (pg_attver=29609024);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN currency SET (pg_attver=29610616);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN low_stock_alerts SET (pg_attver=29611896);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN warranty_price SET (pg_attver=29884992);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN gift_wrap_price SET (pg_attver=29935520);
ALTER TABLE ONLY public.tenant_settings ALTER COLUMN cashier_max_discount SET (pg_attver=29937120);


--
-- Name: tenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tenants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    vertical text DEFAULT 'GENERAL'::text NOT NULL,
    tier text DEFAULT 'STARTER'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    slug text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    owner_name text,
    owner_email text,
    phone text,
    suspended_at timestamp with time zone,
    suspension_reason text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.tenants ALTER COLUMN id SET (pg_attver=27798984);
ALTER TABLE ONLY public.tenants ALTER COLUMN name SET (pg_attver=27798984);
ALTER TABLE ONLY public.tenants ALTER COLUMN vertical SET (pg_attver=27798984);
ALTER TABLE ONLY public.tenants ALTER COLUMN tier SET (pg_attver=27798984);
ALTER TABLE ONLY public.tenants ALTER COLUMN created_at SET (pg_attver=27798984);
ALTER TABLE ONLY public.tenants ALTER COLUMN slug SET (pg_attver=28666624);
ALTER TABLE ONLY public.tenants ALTER COLUMN status SET (pg_attver=28689896);
ALTER TABLE ONLY public.tenants ALTER COLUMN owner_name SET (pg_attver=28695936);
ALTER TABLE ONLY public.tenants ALTER COLUMN owner_email SET (pg_attver=28696376);
ALTER TABLE ONLY public.tenants ALTER COLUMN phone SET (pg_attver=28696840);
ALTER TABLE ONLY public.tenants ALTER COLUMN suspended_at SET (pg_attver=28697280);
ALTER TABLE ONLY public.tenants ALTER COLUMN suspension_reason SET (pg_attver=28697728);
ALTER TABLE ONLY public.tenants ALTER COLUMN updated_at SET (pg_attver=28698176);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    tenant_id uuid,
    branch_id uuid,
    role character varying(30),
    email character varying(150) NOT NULL,
    password_hash text NOT NULL,
    manager_pin_hash text,
    full_name text,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    platform_role text,
    last_login_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['SUPER_ADMIN'::character varying, 'TENANT_OWNER'::character varying, 'STORE_MANAGER'::character varying, 'CASHIER'::character varying, 'INVENTORY_CLERK'::character varying])::text[])))
);
ALTER TABLE ONLY public.users ALTER COLUMN id SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN tenant_id SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN branch_id SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN role SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN email SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN password_hash SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN manager_pin_hash SET (pg_attver=28105096);
ALTER TABLE ONLY public.users ALTER COLUMN full_name SET (pg_attver=28741104);
ALTER TABLE ONLY public.users ALTER COLUMN status SET (pg_attver=28744592);
ALTER TABLE ONLY public.users ALTER COLUMN platform_role SET (pg_attver=28745912);
ALTER TABLE ONLY public.users ALTER COLUMN last_login_at SET (pg_attver=28746424);
ALTER TABLE ONLY public.users ALTER COLUMN updated_at SET (pg_attver=28746872);


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.audit_logs (id, tenant_id, user_id, authorizing_manager_id, action_type, entity_id, payload_snapshot_json, "timestamp", actor_email, ip_address, user_agent, context) FROM stdin;
\.


--
-- Data for Name: auth_sessions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.auth_sessions (id, user_id, jti, refresh_token_hash, context, tenant_id, membership_id, user_agent, ip_address, expires_at, revoked_at, rotated_at, created_at) FROM stdin;
\.


--
-- Data for Name: barcode_sequences; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.barcode_sequences (id, tenant_id, last_number) FROM stdin;
14b29a34-e3f9-429e-b8c5-490d0a277384	11111111-1111-1111-1111-111111111111	9
\.


--
-- Data for Name: billing_events; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.billing_events (id, tenant_id, subscription_id, payment_id, event_type, metadata, actor_user_id, created_at) FROM stdin;
4e62cf61-24fe-441d-aa88-a5f600d8fbd0	11111111-1111-1111-1111-111111111111	fbf14f6f-20cf-481c-aa76-10706ed2bf26	\N	SUBSCRIPTION_MIGRATED	{"note": "Existing shop preserved during SaaS migration", "source": "LEGACY_MIGRATION"}	\N	2026-12-14 02:11:11.468224+06
\.


--
-- Data for Name: branches; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.branches (id, tenant_id, name, created_at, address, tax_rate_config_json, is_active, updated_at) FROM stdin;
22222222-2222-2222-2222-222222222222	11111111-1111-1111-1111-111111111111	Downtown Flagship	2026-11-22 14:40:48.237476+06	\N	{"default": 0.08}	t	2026-12-14 02:11:11.286124+06
22222222-2222-2222-2222-222222222223	11111111-1111-1111-1111-111111111111	Airport Kiosk	2026-11-30 14:11:14.120146+06	\N	{"default": 0.08}	t	2026-12-14 02:11:11.286124+06
22222222-2222-2222-2222-222222222224	11111111-1111-1111-1111-111111111111	Mall Outlet	2026-11-30 14:11:14.120146+06	\N	{"default": 0.08}	t	2026-12-14 02:11:11.286124+06
\.


--
-- Data for Name: contact_messages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.contact_messages (id, name, email, company, message, status, created_at) FROM stdin;
\.


--
-- Data for Name: customers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.customers (id, tenant_id, name, phone, email, tier, wallet_balance, loyalty_points, is_active, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: inventory_levels; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_levels (id, tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold, updated_at, preferred_vendor_id) FROM stdin;
1b89a1db-d16e-4635-9ea9-d69d28182af5	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444402	22222222-2222-2222-2222-222222222222	9	2	2026-11-22 14:40:48.243448+06	\N
dbdd70d0-d8d9-4f62-8987-b45cd632b514	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444403	22222222-2222-2222-2222-222222222222	15	5	2026-11-22 14:40:48.243448+06	\N
4e35e0a8-74da-41bd-b724-6b6db3328af9	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444404	22222222-2222-2222-2222-222222222222	3	2	2026-11-22 14:40:48.243448+06	\N
7b536988-6a0c-45f5-a5de-2b4f88646ee5	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444405	22222222-2222-2222-2222-222222222222	5	2	2026-11-22 14:40:48.243448+06	\N
b594e4fd-86f9-4dcc-a678-3477510c685b	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444408	22222222-2222-2222-2222-222222222222	2	2	2026-11-22 14:40:48.243448+06	\N
1e137826-97d4-4884-b1ff-30e8cc850a09	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444406	22222222-2222-2222-2222-222222222222	72	10	2026-11-22 14:44:41.665983+06	\N
35539a80-1698-451d-9dfc-abd329e5642c	11111111-1111-1111-1111-111111111111	d36adbbc-be30-4395-a71e-29e1c1016e89	22222222-2222-2222-2222-222222222222	100	5	2026-11-29 22:00:55.628285+06	\N
7cd68603-6949-495b-af26-70e5610331cf	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444401	22222222-2222-2222-2222-222222222223	4	2	2026-11-30 14:11:14.133311+06	\N
432ba16b-21ac-4b88-9aed-3e7433cfae8b	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444402	22222222-2222-2222-2222-222222222223	3	2	2026-11-30 14:11:14.133311+06	\N
0fac072f-d5b9-4372-9202-ecdcbb5115a4	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444405	22222222-2222-2222-2222-222222222223	2	2	2026-11-30 14:11:14.133311+06	\N
08c500f1-88ab-4638-a556-0891b9630182	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444406	22222222-2222-2222-2222-222222222223	30	10	2026-11-30 14:11:14.133311+06	\N
574a3edd-8608-44e8-817c-dabf1111d69d	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444407	22222222-2222-2222-2222-222222222223	0	2	2026-11-30 14:11:14.133311+06	\N
4b56992b-021a-4109-9e20-d59b8d380f85	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444408	22222222-2222-2222-2222-222222222223	1	2	2026-11-30 14:11:14.133311+06	\N
ab66ef27-4f28-4686-8c27-27da99deb334	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444401	22222222-2222-2222-2222-222222222224	8	3	2026-11-30 14:11:14.143298+06	\N
75f91b35-5327-4bc8-8bdd-1fe872ea6baa	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444402	22222222-2222-2222-2222-222222222224	5	3	2026-11-30 14:11:14.143298+06	\N
62f1eec7-abed-4736-9682-8e4440260734	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444403	22222222-2222-2222-2222-222222222224	20	3	2026-11-30 14:11:14.143298+06	\N
576d6c52-39e6-4ff1-9a45-56c29c444802	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444404	22222222-2222-2222-2222-222222222224	0	3	2026-11-30 14:11:14.143298+06	\N
b8e49e0b-75d0-4871-9cf9-47b7ceb8a720	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444405	22222222-2222-2222-2222-222222222224	4	3	2026-11-30 14:11:14.143298+06	\N
aca0cd1e-9cb9-4256-a23a-45d6ea9aa309	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444407	22222222-2222-2222-2222-222222222224	8	3	2026-11-30 14:11:14.143298+06	\N
01b91f34-0bba-4161-b2ae-0b9378656d76	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444408	22222222-2222-2222-2222-222222222224	5	3	2026-11-30 14:11:14.143298+06	\N
4593866e-cec3-4de7-86ac-1cf742d60177	11111111-1111-1111-1111-111111111111	d36adbbc-be30-4395-a71e-29e1c1016e89	22222222-2222-2222-2222-222222222224	80	3	2026-11-30 14:11:14.143298+06	\N
4b6d8697-3d8b-4155-9811-bcb4f1a45e3a	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444401	22222222-2222-2222-2222-222222222222	23	3	2026-11-22 14:44:46.066757+06	\N
acddb536-7070-4124-8245-a9288206e713	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444407	22222222-2222-2222-2222-222222222222	0	2	2026-11-30 14:41:09.807758+06	\N
f052b135-789d-4776-b879-66f28ab951f0	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444406	22222222-2222-2222-2222-222222222224	38	10	2026-11-30 17:07:45.885224+06	\N
579f0ba6-fc1b-4d31-9e1f-571c8c8dd0cf	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444404	22222222-2222-2222-2222-222222222223	0	2	2026-11-30 19:51:47.785847+06	\N
20679fb1-0526-418d-821c-d6cc1fb1bfde	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444403	22222222-2222-2222-2222-222222222223	2	2	2026-12-08 00:39:22.730519+06	\N
13549859-8ebc-481b-9f84-2e0112afdd61	11111111-1111-1111-1111-111111111111	d36adbbc-be30-4395-a71e-29e1c1016e89	22222222-2222-2222-2222-222222222223	39	2	2026-12-08 00:39:22.730519+06	\N
\.


--
-- Data for Name: inventory_movements; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.inventory_movements (id, tenant_id, branch_id, product_id, qty_delta, reason, reference_id, user_id, note, created_at) FROM stdin;
\.


--
-- Data for Name: notifications; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.notifications (id, tenant_id, user_id, type, title, body, read_at, created_at) FROM stdin;
\.


--
-- Data for Name: order_line_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.order_line_items (id, tenant_id, order_id, product_id, sku, product_name, qty, unit_price, applied_decorators_json, cost_price, discount_amount, line_total) FROM stdin;
8406a872-78c5-471b-a4b7-91522fa5b9c0	11111111-1111-1111-1111-111111111111	5ea2bc11-68f3-4a7c-807d-719856656d11	44444444-4444-4444-4444-444444444401	PS5-001	PlayStation 5	1	499.99	[]	0.00	0.00	0.00
0c2a4c5b-f1c0-485b-9459-e6c2401a5f90	11111111-1111-1111-1111-111111111111	971a4af1-5efe-401f-ba13-07d2c2a4084c	44444444-4444-4444-4444-444444444407	AIR-PRO2	Wireless Earbuds	1	249.00	[]	0.00	0.00	0.00
36629024-255f-4ed0-8780-594cab9a1bf7	11111111-1111-1111-1111-111111111111	e62761c3-aa26-4744-807d-f8d63e42bcf1	44444444-4444-4444-4444-444444444407	AIR-PRO2	Wireless Earbuds	1	249.00	[]	0.00	0.00	0.00
affcdfbb-cec3-4fe1-8232-3b040762c2db	11111111-1111-1111-1111-111111111111	50cdf7f8-f02c-4d8c-bc4f-34756ad25b27	44444444-4444-4444-4444-444444444406	DEP-MUG-04	Ceramic Mug	2	12.99	[]	0.00	0.00	0.00
041981ce-86ae-4118-ba14-765a5a2cde31	11111111-1111-1111-1111-111111111111	ddd4202d-5be5-48da-a7ea-93cbe4cb8b28	44444444-4444-4444-4444-444444444404	GME-TRD-01	Used Switch (Mint)	1	210.00	[]	0.00	0.00	0.00
2c072edf-586c-43ae-94d9-f3b37127b583	11111111-1111-1111-1111-111111111111	ddd4202d-5be5-48da-a7ea-93cbe4cb8b28	d36adbbc-be30-4395-a71e-29e1c1016e89	COKE-500	Coca-Cola 500ml	1	2.99	[]	0.00	0.00	0.00
317824bf-a89d-422c-848d-11f3b4302e2c	11111111-1111-1111-1111-111111111111	e9f02405-b967-43ba-8c23-52be7dce32e3	44444444-4444-4444-4444-444444444403	DJK-M-BLK	Denim Jacket M/Black	4	79.50	[]	0.00	0.00	0.00
f883ebb1-ae23-4a44-8cb8-1684722d7b6d	11111111-1111-1111-1111-111111111111	e9f02405-b967-43ba-8c23-52be7dce32e3	d36adbbc-be30-4395-a71e-29e1c1016e89	COKE-500	Coca-Cola 500ml	5	2.99	[]	0.00	0.00	0.00
\.


--
-- Data for Name: order_payments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.order_payments (id, tenant_id, order_id, method, amount, reference, created_at) FROM stdin;
\.


--
-- Data for Name: orders; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.orders (id, tenant_id, branch_id, cashier_id, customer_id, order_state, payment_method, customer_tier, subtotal, discount_total, tax_total, grand_total, receipt_text, created_at, idempotency_key, tax_rate, cashier_name, notes, refunded_at, refund_reason, updated_at) FROM stdin;
5ea2bc11-68f3-4a7c-807d-719856656d11	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222222	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CARD	STANDARD	499.99	0.00	40.00	539.99	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222222) ===\n1x PlayStation 5 - $499.99\nSubtotal: $499.99 | Discount: -$0.00\nTax: $40.00 | TOTAL: $539.99\nReturn Barcode: *ORD-1796027150089*	2026-11-30 14:25:50.089567+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
971a4af1-5efe-401f-ba13-07d2c2a4084c	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222222	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CARD	STANDARD	249.00	0.00	19.92	268.92	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222222) ===\n1x Wireless Earbuds [SN:SN-AIR001] - $249.00\nSubtotal: $249.00 | Discount: -$0.00\nTax: $19.92 | TOTAL: $268.92\nReturn Barcode: *ORD-1796028040117*	2026-11-30 14:40:40.305066+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
e62761c3-aa26-4744-807d-f8d63e42bcf1	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222222	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CASH	STANDARD	249.00	0.00	19.92	268.92	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222222) ===\n1x Wireless Earbuds [SN:SN-AIR002] - $249.00\nSubtotal: $249.00 | Discount: -$0.00\nTax: $19.92 | TOTAL: $268.92\nReturn Barcode: *ORD-1796028069686*	2026-11-30 14:41:09.807758+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
50cdf7f8-f02c-4d8c-bc4f-34756ad25b27	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222224	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CARD	STANDARD	25.98	0.00	2.08	28.06	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222224) ===\n2x Ceramic Mug - $12.99\nSubtotal: $25.98 | Discount: -$0.00\nTax: $2.08 | TOTAL: $28.06\nReturn Barcode: *ORD-1796036865876*	2026-11-30 17:07:45.885224+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
ddd4202d-5be5-48da-a7ea-93cbe4cb8b28	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222223	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CARD	STANDARD	212.99	0.00	17.04	230.03	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222223) ===\n1x Used Switch (Mint) - $210.00\n1x Coca-Cola 500ml - $2.99\nSubtotal: $212.99 | Discount: -$0.00\nTax: $17.04 | TOTAL: $230.03\nReturn Barcode: *ORD-1796046707516*	2026-11-30 19:51:47.785847+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
e9f02405-b967-43ba-8c23-52be7dce32e3	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222223	33333333-3333-3333-3333-333333333333	\N	COMPLETED	CARD	STANDARD	332.95	0.00	26.64	359.59	=== OmniRetail Tenant (22222222-2222-2222-2222-222222222223) ===\n4x Denim Jacket M/Black - $79.50\n5x Coca-Cola 500ml - $2.99\nSubtotal: $332.95 | Discount: -$0.00\nTax: $26.64 | TOTAL: $359.59\nReturn Barcode: *ORD-1796046637652*	2026-12-08 00:39:22.730519+06	\N	0.0800	\N	\N	\N	\N	2026-12-14 02:11:11.286124+06
\.


--
-- Data for Name: password_reset_tokens; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at) FROM stdin;
\.


--
-- Data for Name: payments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payments (id, tenant_id, subscription_id, amount, currency, method, reference, payer_note, status, submitted_by, verified_by, submitted_at, verified_at, rejection_reason, created_at, billing_interval, provider_payload, updated_at) FROM stdin;
\.


--
-- Data for Name: platform_settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.platform_settings (id, platform_name, support_email, monthly_price, annual_price, currency, grace_period_days, trial_days, registration_enabled, trials_enabled, updated_at, support_phone, company_address, maintenance_mode) FROM stdin;
1	OmniRetail	\N	1999.00	19999.00	BDT	7	14	t	t	2026-12-14 02:11:11.468224+06	\N	\N	f
\.


--
-- Data for Name: product_serials; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.product_serials (id, tenant_id, product_id, branch_id, serial_imei, status, warranty_expiry, created_at) FROM stdin;
4caefc2a-f2f1-433e-99e7-3042f6011b22	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444407	22222222-2222-2222-2222-222222222222	SN-AIR001	SOLD	2027-11-30	2026-11-30 14:40:40.305066+06
4bb40f5e-5a37-4487-95c6-0949cfad4bb8	11111111-1111-1111-1111-111111111111	44444444-4444-4444-4444-444444444407	22222222-2222-2222-2222-222222222222	SN-AIR002	SOLD	2027-11-30	2026-11-30 14:41:09.807758+06
\.


--
-- Data for Name: products; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.products (id, tenant_id, sku, barcode, name, product_type, base_price, cost_price, category, icon_emoji, aisle_bin_location, created_at, barcode_source, barcode_assigned_at, image_url, is_active, deleted_at, updated_at) FROM stdin;
44444444-4444-4444-4444-444444444401	11111111-1111-1111-1111-111111111111	PS5-001	POS000000001	PlayStation 5	SERIALIZED	499.99	410.00	Gaming	🎮	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444402	11111111-1111-1111-1111-111111111111	IPH-16P	POS000000002	iPhone 16 Pro	SERIALIZED	999.00	820.00	Electronics	📱	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444403	11111111-1111-1111-1111-111111111111	DJK-M-BLK	POS000000003	Denim Jacket M/Black	MATRIX	79.50	34.00	Apparel	🧥	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444404	11111111-1111-1111-1111-111111111111	GME-TRD-01	POS000000004	Used Switch (Mint)	TRADE_IN	210.00	140.00	Gaming	🕹️	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444405	11111111-1111-1111-1111-111111111111	BND-GAMER	POS000000005	Gamer Starter Bundle	BUNDLE	589.99	470.00	Gaming	📦	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444406	11111111-1111-1111-1111-111111111111	DEP-MUG-04	POS000000006	Ceramic Mug	STANDARD	12.99	4.20	Department	☕	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444407	11111111-1111-1111-1111-111111111111	AIR-PRO2	POS000000007	Wireless Earbuds	SERIALIZED	249.00	170.00	Electronics	🎧	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
44444444-4444-4444-4444-444444444408	11111111-1111-1111-1111-111111111111	DJK-XL-IND	POS000000008	Denim Jacket XL/Indigo	MATRIX	79.50	34.00	Apparel	🧥	\N	2026-11-22 14:40:48.239305+06	INTERNAL	2026-11-29 15:20:57.448059+06	\N	t	\N	2026-12-14 02:11:11.286124+06
d36adbbc-be30-4395-a71e-29e1c1016e89	11111111-1111-1111-1111-111111111111	COKE-500	049000028904	Coca-Cola 500ml	STANDARD	2.99	1.20	Beverages	??	\N	2026-11-29 22:00:55.628285+06	MANUFACTURER	2026-11-30 14:16:53.402321+06	\N	t	\N	2026-12-14 02:11:11.286124+06
\.


--
-- Data for Name: promotions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.promotions (id, tenant_id, name, type, value, starts_at, ends_at, is_active, created_at) FROM stdin;
\.


--
-- Data for Name: purchase_order_items; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.purchase_order_items (id, tenant_id, purchase_order_id, product_id, qty_ordered, qty_received, unit_cost) FROM stdin;
\.


--
-- Data for Name: purchase_orders; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.purchase_orders (id, tenant_id, branch_id, supplier_id, po_number, status, total, notes, created_by, created_at, updated_at, received_at) FROM stdin;
\.


--
-- Data for Name: refunds; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.refunds (id, tenant_id, order_id, amount, reason, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (filename, applied_at) FROM stdin;
001_baseline_reconcile.sql	2026-12-14 02:11:11.286124+06
002_identity_and_memberships.sql	2026-12-14 02:11:11.376772+06
003_saas_billing.sql	2026-12-14 02:11:11.468224+06
004_business_modules.sql	2026-12-14 02:11:11.56176+06
005_rls_consolidation.sql	2026-12-14 02:11:11.730317+06
006_platform_defaults.sql	2026-12-14 02:11:11.77236+06
007_operational_policy.sql	2026-12-14 02:11:11.780513+06
008_shop_pos_config.sql	2026-12-14 02:19:54.707203+06
009_payment_metadata.sql	2026-12-14 02:19:54.745222+06
\.


--
-- Data for Name: subscriptions; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.subscriptions (id, tenant_id, plan_code, billing_interval, status, amount, currency, started_at, current_period_start, current_period_end, trial_ends_at, cancelled_at, source, created_at, updated_at) FROM stdin;
fbf14f6f-20cf-481c-aa76-10706ed2bf26	11111111-1111-1111-1111-111111111111	OMNIRETAIL	ANNUAL	ACTIVE	0.00	BDT	2026-11-22 14:40:48.234882+06	2026-12-14 02:11:11.468224+06	2027-12-14 02:11:11.468224+06	\N	\N	LEGACY_MIGRATION	2026-12-14 02:11:11.468224+06	2026-12-14 02:11:11.468224+06
\.


--
-- Data for Name: suppliers; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.suppliers (id, tenant_id, name, contact_name, phone, email, address, is_active, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: tenant_memberships; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tenant_memberships (id, user_id, tenant_id, branch_id, role, permissions, status, created_at, updated_at) FROM stdin;
0306c4c4-08c8-4ddc-a2c2-523cc11bc2c5	33333333-3333-3333-3333-333333333333	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222222	CASHIER	{}	ACTIVE	2026-12-14 02:11:11.376772+06	2026-12-14 02:11:11.376772+06
\.


--
-- Data for Name: tenant_settings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tenant_settings (tenant_id, receipt_footer, tax_rate, low_stock_threshold, invoice_prefix, timezone, updated_at, cashier_discount_limit, manager_discount_limit, currency, low_stock_alerts, warranty_price, gift_wrap_price, cashier_max_discount) FROM stdin;
11111111-1111-1111-1111-111111111111	Thank you for your business!	0.0800	5	INV	Asia/Dhaka	2026-12-14 02:11:11.56176+06	10.00	100.00	BDT	t	29.99	4.99	10.00
\.


--
-- Data for Name: tenants; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.tenants (id, name, vertical, tier, created_at, slug, status, owner_name, owner_email, phone, suspended_at, suspension_reason, updated_at) FROM stdin;
11111111-1111-1111-1111-111111111111	Demo Retail	ELECTRONICS	OMNIRETAIL	2026-11-22 14:40:48.234882+06	demo-retail-11111111	ACTIVE	\N	cashier@omniretail.demo	\N	\N	\N	2026-12-14 02:11:11.286124+06
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, tenant_id, branch_id, role, email, password_hash, manager_pin_hash, full_name, status, platform_role, last_login_at, updated_at) FROM stdin;
33333333-3333-3333-3333-333333333333	11111111-1111-1111-1111-111111111111	22222222-2222-2222-2222-222222222222	CASHIER	cashier@omniretail.demo	$2b$12$I6ub7DtEEYzQkKpHDdtdU..D5.C16ovesmkBRjTW1QZK7IirWAqRC	$2b$12$bi9Z7iugqjoqq7qhd51sEOx2iGJ254QQ.sFFcqLXigkPrSSa5SzfW	Demo Cashier	ACTIVE	\N	\N	2026-12-14 11:48:32.88733+06
\.


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_jti_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_jti_key UNIQUE (jti);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: barcode_sequences barcode_sequences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barcode_sequences
    ADD CONSTRAINT barcode_sequences_pkey PRIMARY KEY (id);


--
-- Name: barcode_sequences barcode_sequences_tenant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barcode_sequences
    ADD CONSTRAINT barcode_sequences_tenant_id_key UNIQUE (tenant_id);


--
-- Name: billing_events billing_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_events
    ADD CONSTRAINT billing_events_pkey PRIMARY KEY (id);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: contact_messages contact_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contact_messages
    ADD CONSTRAINT contact_messages_pkey PRIMARY KEY (id);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: inventory_levels inventory_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_pkey PRIMARY KEY (id);


--
-- Name: inventory_levels inventory_levels_product_id_branch_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_product_id_branch_id_key UNIQUE (product_id, branch_id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: order_line_items order_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_line_items
    ADD CONSTRAINT order_line_items_pkey PRIMARY KEY (id);


--
-- Name: order_payments order_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_payments
    ADD CONSTRAINT order_payments_pkey PRIMARY KEY (id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: platform_settings platform_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.platform_settings
    ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (id);


--
-- Name: product_serials product_serials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_serials
    ADD CONSTRAINT product_serials_pkey PRIMARY KEY (id);


--
-- Name: product_serials product_serials_serial_imei_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_serials
    ADD CONSTRAINT product_serials_serial_imei_key UNIQUE (serial_imei);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_tenant_id_sku_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_tenant_id_sku_key UNIQUE (tenant_id, sku);


--
-- Name: promotions promotions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_pkey PRIMARY KEY (id);


--
-- Name: purchase_order_items purchase_order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT purchase_order_items_pkey PRIMARY KEY (id);


--
-- Name: purchase_orders purchase_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_pkey PRIMARY KEY (id);


--
-- Name: purchase_orders purchase_orders_tenant_id_po_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_tenant_id_po_number_key UNIQUE (tenant_id, po_number);


--
-- Name: refunds refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (filename);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: tenant_memberships tenant_memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_pkey PRIMARY KEY (id);


--
-- Name: tenant_memberships tenant_memberships_user_id_tenant_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_user_id_tenant_id_key UNIQUE (user_id, tenant_id);


--
-- Name: tenant_settings tenant_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_settings
    ADD CONSTRAINT tenant_settings_pkey PRIMARY KEY (tenant_id);


--
-- Name: tenants tenants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);


--
-- Name: products uq_products_tenant_barcode; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT uq_products_tenant_barcode UNIQUE (tenant_id, barcode);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_audit_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_tenant ON public.audit_logs USING btree (tenant_id, "timestamp" DESC);


--
-- Name: idx_billing_events_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_billing_events_tenant ON public.billing_events USING btree (tenant_id, created_at DESC);


--
-- Name: idx_branches_tenant_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_branches_tenant_active ON public.branches USING btree (tenant_id, is_active);


--
-- Name: idx_customers_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_phone ON public.customers USING btree (tenant_id, phone);


--
-- Name: idx_customers_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customers_tenant ON public.customers USING btree (tenant_id, name);


--
-- Name: idx_inv_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inv_branch ON public.inventory_levels USING btree (branch_id);


--
-- Name: idx_inv_product_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inv_product_branch ON public.inventory_levels USING btree (product_id, branch_id);


--
-- Name: idx_inventory_levels_tenant_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_levels_tenant_branch ON public.inventory_levels USING btree (tenant_id, branch_id);


--
-- Name: idx_inventory_moves_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_moves_product ON public.inventory_movements USING btree (tenant_id, product_id, branch_id, created_at DESC);


--
-- Name: idx_inventory_moves_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_inventory_moves_tenant ON public.inventory_movements USING btree (tenant_id, created_at DESC);


--
-- Name: idx_memberships_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_tenant ON public.tenant_memberships USING btree (tenant_id, status);


--
-- Name: idx_memberships_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_user ON public.tenant_memberships USING btree (user_id);


--
-- Name: idx_notifications_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_tenant ON public.notifications USING btree (tenant_id, created_at DESC);


--
-- Name: idx_notifications_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notifications_user ON public.notifications USING btree (user_id, read_at);


--
-- Name: idx_order_items_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_order ON public.order_line_items USING btree (order_id);


--
-- Name: idx_order_items_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_tenant ON public.order_line_items USING btree (tenant_id, order_id);


--
-- Name: idx_order_payments_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_payments_order ON public.order_payments USING btree (order_id);


--
-- Name: idx_orders_branch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_branch ON public.orders USING btree (tenant_id, branch_id);


--
-- Name: idx_orders_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_created ON public.orders USING btree (tenant_id, branch_id, created_at DESC);


--
-- Name: idx_orders_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_idempotency ON public.orders USING btree (tenant_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: idx_orders_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_tenant ON public.orders USING btree (tenant_id);


--
-- Name: idx_orders_tenant_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_tenant_created ON public.orders USING btree (tenant_id, created_at DESC);


--
-- Name: idx_payments_reference; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_reference ON public.payments USING btree (reference);


--
-- Name: idx_payments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_status ON public.payments USING btree (status, created_at DESC);


--
-- Name: idx_payments_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_tenant ON public.payments USING btree (tenant_id, created_at DESC);


--
-- Name: idx_payments_tenant_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_tenant_status ON public.payments USING btree (tenant_id, status, created_at DESC);


--
-- Name: idx_po_items_po; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_po_items_po ON public.purchase_order_items USING btree (purchase_order_id);


--
-- Name: idx_products_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_active ON public.products USING btree (tenant_id, is_active);


--
-- Name: idx_products_barcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_barcode ON public.products USING btree (barcode) WHERE (barcode IS NOT NULL);


--
-- Name: idx_products_sku; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_sku ON public.products USING btree (tenant_id, sku);


--
-- Name: idx_products_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_tenant ON public.products USING btree (tenant_id);


--
-- Name: idx_purchase_orders_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_purchase_orders_tenant ON public.purchase_orders USING btree (tenant_id, created_at DESC);


--
-- Name: idx_reset_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reset_tokens_user ON public.password_reset_tokens USING btree (user_id, expires_at DESC);


--
-- Name: idx_sessions_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_active ON public.auth_sessions USING btree (jti) WHERE (revoked_at IS NULL);


--
-- Name: idx_sessions_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_expiry ON public.auth_sessions USING btree (expires_at);


--
-- Name: idx_sessions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sessions_user ON public.auth_sessions USING btree (user_id, expires_at DESC);


--
-- Name: idx_subscriptions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_status ON public.subscriptions USING btree (status, current_period_end);


--
-- Name: idx_subscriptions_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_subscriptions_tenant ON public.subscriptions USING btree (tenant_id, created_at DESC);


--
-- Name: idx_suppliers_tenant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suppliers_tenant ON public.suppliers USING btree (tenant_id, name);


--
-- Name: idx_tenants_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tenants_status ON public.tenants USING btree (status);


--
-- Name: idx_users_email_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_email_lower ON public.users USING btree (lower((email)::text));


--
-- Name: uq_orders_tenant_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_orders_tenant_idempotency ON public.orders USING btree (tenant_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: uq_subscriptions_live; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_subscriptions_live ON public.subscriptions USING btree (tenant_id) WHERE (status = ANY (ARRAY['PENDING'::text, 'ACTIVE'::text, 'PAST_DUE'::text]));


--
-- Name: audit_logs audit_logs_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: auth_sessions auth_sessions_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.tenant_memberships(id) ON DELETE CASCADE;


--
-- Name: auth_sessions auth_sessions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: auth_sessions auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: barcode_sequences barcode_sequences_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.barcode_sequences
    ADD CONSTRAINT barcode_sequences_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: billing_events billing_events_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_events
    ADD CONSTRAINT billing_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: billing_events billing_events_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_events
    ADD CONSTRAINT billing_events_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;


--
-- Name: billing_events billing_events_subscription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_events
    ADD CONSTRAINT billing_events_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.subscriptions(id) ON DELETE SET NULL;


--
-- Name: billing_events billing_events_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.billing_events
    ADD CONSTRAINT billing_events_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: branches branches_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: customers customers_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: inventory_levels inventory_levels_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: inventory_levels inventory_levels_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: inventory_levels inventory_levels_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: inventory_movements inventory_movements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: inventory_movements inventory_movements_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: inventory_movements inventory_movements_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: inventory_movements inventory_movements_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: notifications notifications_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: order_line_items order_line_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_line_items
    ADD CONSTRAINT order_line_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_line_items order_line_items_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_line_items
    ADD CONSTRAINT order_line_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: order_payments order_payments_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_payments
    ADD CONSTRAINT order_payments_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_payments order_payments_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_payments
    ADD CONSTRAINT order_payments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: orders orders_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: orders orders_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: password_reset_tokens password_reset_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: payments payments_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: payments payments_subscription_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.subscriptions(id) ON DELETE SET NULL;


--
-- Name: payments payments_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: payments payments_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: product_serials product_serials_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_serials
    ADD CONSTRAINT product_serials_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE CASCADE;


--
-- Name: product_serials product_serials_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_serials
    ADD CONSTRAINT product_serials_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_serials product_serials_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_serials
    ADD CONSTRAINT product_serials_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: products products_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: promotions promotions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT promotions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: purchase_order_items purchase_order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT purchase_order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: purchase_order_items purchase_order_items_purchase_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT purchase_order_items_purchase_order_id_fkey FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id) ON DELETE CASCADE;


--
-- Name: purchase_order_items purchase_order_items_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_order_items
    ADD CONSTRAINT purchase_order_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: purchase_orders purchase_orders_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: purchase_orders purchase_orders_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: purchase_orders purchase_orders_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: purchase_orders purchase_orders_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.purchase_orders
    ADD CONSTRAINT purchase_orders_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: refunds refunds_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: refunds refunds_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: refunds refunds_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: subscriptions subscriptions_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: suppliers suppliers_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE SET NULL;


--
-- Name: tenant_memberships tenant_memberships_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: tenant_memberships tenant_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_memberships
    ADD CONSTRAINT tenant_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: tenant_settings tenant_settings_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tenant_settings
    ADD CONSTRAINT tenant_settings_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: users users_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: users users_tenant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id) ON DELETE CASCADE;


--
-- Name: audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: barcode_sequences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.barcode_sequences ENABLE ROW LEVEL SECURITY;

--
-- Name: branches; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

--
-- Name: customers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_levels; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_levels ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: order_line_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_line_items ENABLE ROW LEVEL SECURITY;

--
-- Name: order_payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_payments ENABLE ROW LEVEL SECURITY;

--
-- Name: orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

--
-- Name: product_serials; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_serials ENABLE ROW LEVEL SECURITY;

--
-- Name: products; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

--
-- Name: promotions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_order_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

--
-- Name: purchase_orders; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;

--
-- Name: refunds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;

--
-- Name: barcode_sequences rls_barcode_sequences; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rls_barcode_sequences ON public.barcode_sequences USING (((tenant_id)::text = current_setting('app.current_tenant_id'::text, true)));


--
-- Name: suppliers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_logs tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.audit_logs USING ((((tenant_id IS NULL) AND (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text) IS NULL)) OR (tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid))) WITH CHECK ((((tenant_id IS NULL) AND (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text) IS NULL)) OR (tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)));


--
-- Name: branches tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.branches USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: customers tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.customers USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: inventory_levels tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.inventory_levels USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: inventory_movements tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.inventory_movements USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: notifications tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.notifications USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: order_line_items tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.order_line_items USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: order_payments tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.order_payments USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: orders tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.orders USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: product_serials tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.product_serials USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: products tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.products USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: promotions tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.promotions USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: purchase_order_items tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.purchase_order_items USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: purchase_orders tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.purchase_orders USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: refunds tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.refunds USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: suppliers tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.suppliers USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: tenant_settings tenant_isolation_canonical; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_canonical ON public.tenant_settings USING ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid)) WITH CHECK ((tenant_id = (NULLIF(current_setting('app.current_tenant_id'::text, true), ''::text))::uuid));


--
-- Name: users tenant_isolation_users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation_users ON public.users USING ((tenant_id = (current_setting('app.current_tenant_id'::text, true))::uuid));


--
-- Name: tenant_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tenant_settings ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


