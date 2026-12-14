"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PostgresOrderRepository = void 0;
/**
 * Tenant-scoped order persistence. The tenant id is supplied by the
 * authenticated session, never by the client, and every statement filters by it.
 */
class PostgresOrderRepository {
    client;
    tenantId;
    constructor(client, tenantId) {
        this.client = client;
        this.tenantId = tenantId;
    }
    async save(order, receiptText, options = {}) {
        if (order.tenantId !== this.tenantId)
            throw new Error('Tenant mismatch while saving order.');
        const orderRes = await this.client.query(`INSERT INTO orders
         (id, tenant_id, branch_id, cashier_id, customer_id, order_state, payment_method, customer_tier,
          subtotal, discount_total, tax_total, grand_total, receipt_text,
          idempotency_key, tax_rate, cashier_name, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       RETURNING id`, [
            order.id,
            this.tenantId,
            order.branchId,
            order.cashierId || null,
            order.customerId || null,
            order.stateName,
            order.paymentMethod || 'CARD',
            order.customerTier,
            order.subtotal,
            order.discountTotal,
            order.taxTotal,
            order.grandTotal,
            receiptText || null,
            options.idempotencyKey || null,
            options.taxRate ?? 0.08,
            options.cashierName || null,
            options.notes || null,
        ]);
        const orderId = orderRes.rows[0].id;
        for (const item of order.items) {
            const productId = /^[0-9a-f-]{36}$/i.test(item.productId) ? item.productId : null;
            await this.client.query(`INSERT INTO order_line_items
           (tenant_id, order_id, product_id, sku, product_name, qty, unit_price,
            applied_decorators_json, line_total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [
                this.tenantId,
                orderId,
                productId,
                item.sku,
                item.name,
                item.qty,
                item.getPrice(),
                JSON.stringify(item.decorators || []),
                Number((item.getPrice() * item.qty).toFixed(2)),
            ]);
        }
        return { id: orderId, replay: false };
    }
    async findByIdempotencyKey(key) {
        const res = await this.client.query(`SELECT id, receipt_text FROM orders
       WHERE tenant_id=$1 AND idempotency_key=$2 LIMIT 1`, [this.tenantId, key]);
        if (!res.rows[0])
            return null;
        return { id: res.rows[0].id, receiptText: res.rows[0].receipt_text };
    }
    async findSummary(orderId) {
        const res = await this.client.query(`SELECT o.*, b.name AS branch_name,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'productId', li.product_id, 'sku', li.sku, 'name', li.product_name,
                  'qty', li.qty, 'unitPrice', li.unit_price, 'lineTotal', li.line_total,
                  'decorators', li.applied_decorators_json
                ) ORDER BY li.id)
                FROM order_line_items li WHERE li.order_id=o.id AND li.tenant_id=o.tenant_id
              ), '[]'::json) AS items
       FROM orders o
       LEFT JOIN branches b ON b.id=o.branch_id AND b.tenant_id=o.tenant_id
       WHERE o.id=$1 AND o.tenant_id=$2`, [orderId, this.tenantId]);
        return res.rows[0] || null;
    }
    async findById(orderId) {
        const r = await this.findSummary(orderId);
        if (!r)
            return null;
        return {
            id: r.id,
            tenantId: r.tenant_id,
            branchId: r.branch_id,
            cashierId: r.cashier_id,
            customerId: r.customer_id,
            customerTier: r.customer_tier || 'STANDARD',
            items: [],
            stateName: r.order_state,
            subtotal: Number(r.subtotal),
            discountTotal: Number(r.discount_total),
            taxTotal: Number(r.tax_total),
            grandTotal: Number(r.grand_total),
            createdAt: r.created_at,
        };
    }
    async findByBranch(branchId, limit = 100) {
        return this.findAll({ branchId, limit });
    }
    async findAll(filters) {
        const conditions = ['o.tenant_id = $1'];
        const params = [this.tenantId];
        let idx = 2;
        if (filters?.branchId && filters.branchId !== 'ALL') {
            conditions.push(`o.branch_id = $${idx++}`);
            params.push(filters.branchId);
        }
        if (filters?.paymentMethod && filters.paymentMethod !== 'ALL') {
            conditions.push(`o.payment_method = $${idx++}`);
            params.push(filters.paymentMethod);
        }
        if (filters?.dateRange) {
            if (filters.dateRange === 'TODAY')
                conditions.push(`o.created_at >= date_trunc('day', NOW())`);
            else if (filters.dateRange === 'WEEK')
                conditions.push(`o.created_at >= NOW() - INTERVAL '7 days'`);
            else if (filters.dateRange === 'MONTH')
                conditions.push(`o.created_at >= NOW() - INTERVAL '30 days'`);
        }
        if (filters?.search) {
            conditions.push(`(o.id::text LIKE $${idx} OR LOWER(b.name) LIKE $${idx} OR LOWER(COALESCE(o.cashier_name,'')) LIKE $${idx} OR LOWER(o.payment_method) LIKE $${idx})`);
            params.push(`%${filters.search.toLowerCase()}%`);
            idx++;
        }
        const where = 'WHERE ' + conditions.join(' AND ');
        const limit = Math.min(Number(filters?.limit) || 200, 500);
        params.push(limit);
        const res = await this.client.query(`SELECT o.id, o.branch_id, COALESCE(b.name, 'Branch') AS branch_name,
              o.cashier_id, o.cashier_name, o.customer_id, o.order_state, o.payment_method, o.customer_tier,
              o.subtotal, o.discount_total, o.tax_total, o.grand_total,
              o.receipt_text, o.created_at,
              COALESCE(
                json_agg(json_build_object(
                  'sku', li.sku, 'name', li.product_name, 'qty', li.qty,
                  'unitPrice', li.unit_price, 'lineTotal', li.line_total
                ) ORDER BY li.id) FILTER (WHERE li.id IS NOT NULL),
                '[]'::json
              ) AS items
       FROM orders o
       LEFT JOIN branches b ON b.id = o.branch_id AND b.tenant_id = o.tenant_id
       LEFT JOIN order_line_items li ON li.order_id = o.id AND li.tenant_id = o.tenant_id
       ${where}
       GROUP BY o.id, b.name
       ORDER BY o.created_at DESC
       LIMIT $${idx}`, params);
        return res.rows;
    }
    async getDashboard(branchId) {
        const conditions = [`tenant_id = $1`, `order_state = 'COMPLETED'`];
        const weeklyConditions = [`tenant_id = $1`, `order_state = 'COMPLETED'`];
        const params = [this.tenantId];
        if (branchId && branchId !== 'ALL') {
            conditions.push(`branch_id = $2`);
            weeklyConditions.push(`branch_id = $2`);
            params.push(branchId);
        }
        conditions.push(`created_at >= date_trunc('day', NOW())`);
        weeklyConditions.push(`created_at >= NOW() - INTERVAL '7 days'`);
        const [today, weekly, top, low] = await Promise.all([
            this.client.query(`SELECT COUNT(*)::int AS order_count,
                COALESCE(SUM(grand_total),0)::numeric AS total_revenue,
                COALESCE(SUM(discount_total),0)::numeric AS total_discounts,
                COALESCE(SUM(tax_total),0)::numeric AS total_tax,
                COALESCE(AVG(grand_total),0)::numeric AS avg_order_value,
                COALESCE(SUM(grand_total - tax_total),0)::numeric AS gross_sales
         FROM orders WHERE ${conditions.join(' AND ')}`, params),
            this.client.query(`SELECT to_char(date_trunc('day', created_at),'Dy') AS day,
                COALESCE(SUM(grand_total),0)::numeric AS revenue
         FROM orders WHERE ${weeklyConditions.join(' AND ')}
         GROUP BY date_trunc('day', created_at)
         ORDER BY date_trunc('day', created_at)`, params),
            this.client.query(`SELECT li.product_name AS name, li.sku, SUM(li.qty)::int AS qty,
                SUM(li.line_total)::numeric AS revenue
         FROM order_line_items li
         JOIN orders o ON o.id=li.order_id AND o.tenant_id=li.tenant_id
         WHERE li.tenant_id=$1 AND o.order_state='COMPLETED'
           AND o.created_at >= NOW() - INTERVAL '30 days'
         GROUP BY li.product_name, li.sku
         ORDER BY qty DESC LIMIT 5`, [this.tenantId]),
            this.client.query(`SELECT p.name, p.sku, b.name AS branch_name,
                COALESCE(il.qty_on_hand,0)::int AS qty_on_hand,
                COALESCE(il.reorder_threshold,5)::int AS reorder_threshold
         FROM products p
         JOIN inventory_levels il ON il.product_id=p.id AND il.tenant_id=p.tenant_id
         JOIN branches b ON b.id=il.branch_id AND b.tenant_id=il.tenant_id
         WHERE p.tenant_id=$1 AND p.is_active=TRUE
           AND COALESCE(il.qty_on_hand,0) <= COALESCE(il.reorder_threshold,5)
         ORDER BY qty_on_hand ASC LIMIT 8`, [this.tenantId]),
        ]);
        return {
            today: today.rows[0],
            weekly: weekly.rows,
            topProducts: top.rows,
            lowStock: low.rows,
        };
    }
}
exports.PostgresOrderRepository = PostgresOrderRepository;
