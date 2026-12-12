import { PoolClient } from 'pg';
import { IOrderRepository, OrderFilters } from '../../domain/repositories/IOrderRepository';
import { Order } from '../../domain/types';

export class PostgresOrderRepository implements IOrderRepository {
  constructor(private client: PoolClient) {}

  async save(order: Order, receiptText?: string): Promise<string> {
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validCashierId = (order.cashierId && UUID_REGEX.test(order.cashierId))
      ? order.cashierId
      : '33333333-3333-3333-3333-333333333333';
    const validCustomerId = (order.customerId && UUID_REGEX.test(order.customerId))
      ? order.customerId
      : null;

    const orderRes = await this.client.query(
      `INSERT INTO orders (tenant_id, branch_id, cashier_id, customer_id, order_state, payment_method, customer_tier,
                           subtotal, discount_total, tax_total, grand_total, receipt_text)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        order.tenantId,
        order.branchId,
        validCashierId,
        validCustomerId,
        order.stateName,
        (order as any).paymentMethod || 'CARD',
        order.customerTier,
        order.subtotal,
        order.discountTotal,
        order.taxTotal,
        order.grandTotal,
        receiptText || null,
      ]
    );
    const orderId = orderRes.rows[0].id;

    for (const item of order.items) {
      let pid = item.productId;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pid);
      if (!isUuid) {
        const pRes = await this.client.query(`SELECT id FROM products WHERE sku = $1 LIMIT 1`, [item.sku || pid]);
        if (pRes.rows.length > 0) pid = pRes.rows[0].id;
        else pid = null as any;
      }

      await this.client.query(
        `INSERT INTO order_line_items (tenant_id, order_id, product_id, sku, product_name, qty, unit_price, applied_decorators_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          order.tenantId,
          orderId,
          pid || null,
          item.sku,
          item.name,
          item.qty,
          item.getPrice(),
          JSON.stringify(item.decorators || []),
        ]
      );
    }
    return orderId;
  }

  async findById(orderId: string): Promise<Order | null> {
    const res = await this.client.query(
      `SELECT o.*, b.name AS branch_name FROM orders o
       LEFT JOIN branches b ON b.id = o.branch_id
       WHERE o.id = $1`,
      [orderId]
    );
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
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

  async findByBranch(branchId: string, limit = 100): Promise<any[]> {
    return this.findAll({ branchId, limit });
  }

  async findAll(filters?: OrderFilters): Promise<any[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (filters?.branchId && filters.branchId !== 'ALL') {
      conditions.push(`o.branch_id = $${idx++}`);
      params.push(filters.branchId);
    }
    if (filters?.paymentMethod && filters.paymentMethod !== 'ALL') {
      conditions.push(`o.payment_method = $${idx++}`);
      params.push(filters.paymentMethod);
    }
    if (filters?.dateRange) {
      if (filters.dateRange === 'TODAY') {
        conditions.push(`o.created_at >= date_trunc('day', NOW())`);
      } else if (filters.dateRange === 'WEEK') {
        conditions.push(`o.created_at >= NOW() - INTERVAL '7 days'`);
      } else if (filters.dateRange === 'MONTH') {
        conditions.push(`o.created_at >= NOW() - INTERVAL '30 days'`);
      }
    }
    if (filters?.search) {
      conditions.push(`(o.id::text LIKE $${idx} OR LOWER(b.name) LIKE $${idx} OR LOWER(o.payment_method) LIKE $${idx})`);
      params.push(`%${filters.search.toLowerCase()}%`);
      idx++;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const limit = filters?.limit || 200;
    params.push(limit);

    const query = `
      SELECT o.id, o.branch_id, COALESCE(b.name, 'Branch') AS branch_name,
             o.cashier_id, o.customer_id, o.order_state, o.payment_method, o.customer_tier,
             o.subtotal, o.discount_total, o.tax_total, o.grand_total,
             o.receipt_text, o.created_at,
             COALESCE(
               json_agg(
                 json_build_object(
                   'sku', li.sku,
                   'name', li.product_name,
                   'qty', li.qty,
                   'unitPrice', li.unit_price
                 ) ORDER BY li.id
               ) FILTER (WHERE li.id IS NOT NULL),
               '[]'::json
             ) AS items
      FROM orders o
      LEFT JOIN branches b ON b.id = o.branch_id
      LEFT JOIN order_line_items li ON li.order_id = o.id
      ${where}
      GROUP BY o.id, b.name
      ORDER BY o.created_at DESC
      LIMIT $${idx}`;

    const res = await this.client.query(query, params);
    return res.rows;
  }

  async getDashboard(branchId?: string): Promise<any> {
    const conditions = [`order_state = 'COMPLETED'`];
    const weeklyConditions = [`order_state = 'COMPLETED'`];
    const params: any[] = [];

    if (branchId && branchId !== 'ALL') {
      conditions.push(`branch_id = $1`);
      weeklyConditions.push(`branch_id = $1`);
      params.push(branchId);
    }

    conditions.push(`created_at >= date_trunc('day', NOW())`);
    weeklyConditions.push(`created_at >= NOW() - INTERVAL '7 days'`);

    const res = await this.client.query(
      `SELECT
         COUNT(*)::int                             AS order_count,
         COALESCE(SUM(grand_total), 0)::numeric    AS total_revenue,
         COALESCE(SUM(discount_total), 0)::numeric AS total_discounts,
         COALESCE(SUM(tax_total), 0)::numeric      AS total_tax,
         COALESCE(AVG(grand_total), 0)::numeric    AS avg_order_value,
         COALESCE(SUM(grand_total - tax_total - discount_total), 0)::numeric AS gross_sales
       FROM orders
       WHERE ${conditions.join(' AND ')}`,
      params
    );

    const weekly = await this.client.query(
      `SELECT
         to_char(date_trunc('day', created_at), 'Dy') AS day,
         COALESCE(SUM(grand_total), 0)::numeric        AS revenue
       FROM orders
       WHERE ${weeklyConditions.join(' AND ')}
       GROUP BY date_trunc('day', created_at)
       ORDER BY date_trunc('day', created_at)`,
      params
    );

    return { today: res.rows[0], weekly: weekly.rows };
  }
}
