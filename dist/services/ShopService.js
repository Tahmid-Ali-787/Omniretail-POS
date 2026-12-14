"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShopService = void 0;
const pool_1 = require("../infrastructure/db/pool");
const UnitOfWork_1 = require("../infrastructure/db/UnitOfWork");
const AuditService_1 = require("./AuditService");
const CrmAndReportingService_1 = require("./CrmAndReportingService");
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
class ShopService {
    // ── Customers ──────────────────────────────────────────────
    static async listCustomers(tenantId, filters) {
        const conditions = ['tenant_id=$1', 'is_active=TRUE'];
        const params = [tenantId];
        let i = 2;
        if (filters.search) {
            conditions.push(`(name ILIKE $${i} OR COALESCE(phone,'') ILIKE $${i} OR COALESCE(email,'') ILIKE $${i})`);
            params.push(`%${filters.search}%`);
            i++;
        }
        if (filters.tier && filters.tier !== 'ALL') {
            conditions.push(`tier=$${i++}`);
            params.push(filters.tier);
        }
        const limit = Math.min(Number(filters.limit) || 100, 300);
        const offset = ((Number(filters.page) || 1) - 1) * limit;
        const r = await (0, pool_1.platformQuery)(`SELECT id, name, phone, email, tier, wallet_balance, loyalty_points, created_at,
              (SELECT COALESCE(SUM(grand_total),0)::numeric FROM orders o
               WHERE o.customer_id=customers.id AND o.tenant_id=customers.tenant_id AND o.order_state='COMPLETED') AS lifetime_spend,
              (SELECT COUNT(*)::int FROM orders o WHERE o.customer_id=customers.id AND o.tenant_id=customers.tenant_id) AS order_count
       FROM customers WHERE ${conditions.join(' AND ')}
       ORDER BY name LIMIT $${i} OFFSET $${i + 1}`, [...params, limit, offset]);
        return r.rows;
    }
    static async createCustomer(tenantId, userId, input) {
        const name = String(input.name || '').trim();
        if (name.length < 2 || name.length > 120)
            throw new pool_1.HttpError(400, 'Customer name must be 2–120 characters.');
        const tier = String(input.tier || 'STANDARD').toUpperCase();
        if (!['STANDARD', 'VIP', 'EMPLOYEE', 'WHOLESALE'].includes(tier))
            throw new pool_1.HttpError(400, 'Invalid customer tier.');
        const r = await (0, pool_1.platformQuery)(`INSERT INTO customers (tenant_id, name, phone, email, tier)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`, [tenantId, name, input.phone ? String(input.phone).slice(0, 40) : null,
            input.email ? String(input.email).slice(0, 150) : null, tier]);
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'CUSTOMER_CREATED', entityId: r.rows[0].id, payload: { name, tier }, context: 'TENANT',
        });
        return r.rows[0];
    }
    static async updateCustomer(tenantId, userId, customerId, input) {
        if (!(0, pool_1.isUuid)(customerId))
            throw new pool_1.HttpError(400, 'Invalid customer id.');
        const fields = [];
        const params = [];
        let i = 1;
        if (input.name !== undefined) {
            fields.push(`name=$${i++}`);
            params.push(String(input.name).trim().slice(0, 120));
        }
        if (input.phone !== undefined) {
            fields.push(`phone=$${i++}`);
            params.push(String(input.phone).slice(0, 40));
        }
        if (input.email !== undefined) {
            fields.push(`email=$${i++}`);
            params.push(String(input.email).slice(0, 150));
        }
        if (input.tier !== undefined) {
            const tier = String(input.tier).toUpperCase();
            if (!['STANDARD', 'VIP', 'EMPLOYEE', 'WHOLESALE'].includes(tier))
                throw new pool_1.HttpError(400, 'Invalid customer tier.');
            fields.push(`tier=$${i++}`);
            params.push(tier);
        }
        if (input.isActive !== undefined) {
            fields.push(`is_active=$${i++}`);
            params.push(!!input.isActive);
        }
        if (!fields.length)
            throw new pool_1.HttpError(400, 'No changes supplied.');
        fields.push('updated_at=NOW()');
        params.push(customerId, tenantId);
        const r = await (0, pool_1.platformQuery)(`UPDATE customers SET ${fields.join(', ')} WHERE id=$${i++} AND tenant_id=$${i} RETURNING *`, params);
        if (!r.rows[0])
            throw new pool_1.HttpError(404, 'Customer not found.');
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'CUSTOMER_UPDATED', entityId: customerId, payload: input, context: 'TENANT',
        });
        return r.rows[0];
    }
    static async creditWallet(tenantId, userId, customerId, amount, reason) {
        if (!(0, pool_1.isUuid)(customerId))
            throw new pool_1.HttpError(400, 'Invalid customer id.');
        const value = Number(amount);
        if (!Number.isFinite(value) || value <= 0 || value > 1_000_000)
            throw new pool_1.HttpError(400, 'Credit amount is invalid.');
        if (!String(reason || '').trim())
            throw new pool_1.HttpError(400, 'A reason is required.');
        const r = await (0, pool_1.platformQuery)(`UPDATE customers SET wallet_balance = wallet_balance + $1, updated_at=NOW()
       WHERE id=$2 AND tenant_id=$3 RETURNING id, wallet_balance, loyalty_points`, [value, customerId, tenantId]);
        if (!r.rows[0])
            throw new pool_1.HttpError(404, 'Customer not found.');
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'WALLET_CREDITED', entityId: customerId,
            payload: { amount: value, reason: String(reason).slice(0, 300) }, context: 'TENANT',
        });
        return r.rows[0];
    }
    // ── Suppliers ──────────────────────────────────────────────
    static async listSuppliers(tenantId, search) {
        const params = [tenantId];
        let where = 'WHERE tenant_id=$1 AND is_active=TRUE';
        if (search) {
            where += ` AND (name ILIKE $2 OR COALESCE(contact_name,'') ILIKE $2 OR COALESCE(phone,'') ILIKE $2)`;
            params.push(`%${search}%`);
        }
        const r = await (0, pool_1.platformQuery)(`SELECT * FROM suppliers ${where} ORDER BY name`, params);
        return r.rows;
    }
    static async createSupplier(tenantId, userId, input) {
        const name = String(input.name || '').trim();
        if (name.length < 2)
            throw new pool_1.HttpError(400, 'Supplier name is required.');
        const r = await (0, pool_1.platformQuery)(`INSERT INTO suppliers (tenant_id, name, contact_name, phone, email, address)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, [tenantId, name, input.contactName || null, input.phone || null, input.email || null, input.address || null]);
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'SUPPLIER_CREATED', entityId: r.rows[0].id, payload: { name }, context: 'TENANT',
        });
        return r.rows[0];
    }
    // ── Purchase orders ────────────────────────────────────────
    static async listPurchaseOrders(tenantId, status) {
        const params = [tenantId];
        let where = 'WHERE po.tenant_id=$1';
        if (status && status !== 'ALL') {
            where += ' AND po.status=$2';
            params.push(status);
        }
        const r = await (0, pool_1.platformQuery)(`SELECT po.*, b.name AS branch_name, s.name AS supplier_name,
              COALESCE((SELECT json_agg(json_build_object(
                'id', poi.id, 'productId', poi.product_id, 'name', p.name, 'sku', p.sku,
                'qtyOrdered', poi.qty_ordered, 'qtyReceived', poi.qty_received, 'unitCost', poi.unit_cost
              ) ORDER BY poi.id) FROM purchase_order_items poi
              JOIN products p ON p.id=poi.product_id AND p.tenant_id=poi.tenant_id
              WHERE poi.purchase_order_id=po.id), '[]'::json) AS items
       FROM purchase_orders po
       LEFT JOIN branches b ON b.id=po.branch_id AND b.tenant_id=po.tenant_id
       LEFT JOIN suppliers s ON s.id=po.supplier_id AND s.tenant_id=po.tenant_id
       ${where} ORDER BY po.created_at DESC LIMIT 200`, params);
        return r.rows;
    }
    static async createPurchaseOrder(tenantId, userId, input) {
        const branchId = input.branchId;
        if (!(0, pool_1.isUuid)(branchId))
            throw new pool_1.HttpError(400, 'A branch is required.');
        if (!Array.isArray(input.items) || !input.items.length)
            throw new pool_1.HttpError(400, 'At least one item is required.');
        const branch = await (0, pool_1.platformQuery)('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [branchId, tenantId]);
        if (!branch.rows[0])
            throw new pool_1.HttpError(400, 'Branch not found in this shop.');
        if (input.supplierId) {
            const supplier = await (0, pool_1.platformQuery)('SELECT id FROM suppliers WHERE id=$1 AND tenant_id=$2', [input.supplierId, tenantId]);
            if (!supplier.rows[0])
                throw new pool_1.HttpError(400, 'Supplier not found in this shop.');
        }
        const poNumber = `PO-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
        return UnitOfWork_1.UnitOfWork.execute(tenantId, async (uow) => {
            let total = 0;
            const lines = [];
            for (const raw of input.items) {
                if (!(0, pool_1.isUuid)(raw.productId))
                    throw new pool_1.HttpError(400, 'Each purchase line needs a product.');
                const qty = Math.floor(Number(raw.qtyOrdered ?? raw.qty));
                if (!Number.isFinite(qty) || qty < 1 || qty > 100000)
                    throw new pool_1.HttpError(400, 'Purchase quantity is invalid.');
                const product = await uow.products.findById(raw.productId);
                if (!product)
                    throw new pool_1.HttpError(400, 'Product not found in this shop.');
                const unitCost = round2(Number(raw.unitCost ?? product.costPrice));
                if (!Number.isFinite(unitCost) || unitCost < 0)
                    throw new pool_1.HttpError(400, 'Unit cost is invalid.');
                total = round2(total + unitCost * qty);
                lines.push({ productId: product.id, qty, unitCost });
            }
            const po = await uow.sql(`INSERT INTO purchase_orders
           (tenant_id, branch_id, supplier_id, po_number, status, total, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [tenantId, branchId, input.supplierId || null, poNumber,
                ['DRAFT', 'PENDING', 'APPROVED'].includes(String(input.status || 'DRAFT').toUpperCase())
                    ? String(input.status || 'DRAFT').toUpperCase() : 'DRAFT',
                total, input.notes ? String(input.notes).slice(0, 1000) : null, userId]);
            for (const line of lines) {
                await uow.sql(`INSERT INTO purchase_order_items (tenant_id, purchase_order_id, product_id, qty_ordered, unit_cost)
           VALUES ($1,$2,$3,$4,$5)`, [tenantId, po.rows[0].id, line.productId, line.qty, line.unitCost]);
            }
            await uow.audit.append({
                tenantId, userId, actionType: 'PURCHASE_ORDER_CREATED',
                entityId: po.rows[0].id, payloadSnapshot: { poNumber, total, lines: lines.length },
            });
            const created = await uow.sql('SELECT * FROM purchase_orders WHERE id=$1 AND tenant_id=$2', [po.rows[0].id, tenantId]);
            return created.rows[0];
        });
    }
    static async receivePurchaseOrder(tenantId, userId, poId) {
        if (!(0, pool_1.isUuid)(poId))
            throw new pool_1.HttpError(400, 'Invalid purchase order id.');
        return UnitOfWork_1.UnitOfWork.execute(tenantId, async (uow) => {
            const po = await uow.sql(`SELECT * FROM purchase_orders WHERE id=$1 AND tenant_id=$2 FOR UPDATE`, [poId, tenantId]);
            if (!po.rows[0])
                throw new pool_1.HttpError(404, 'Purchase order not found.');
            if (po.rows[0].status === 'RECEIVED')
                throw new pool_1.HttpError(409, 'This purchase order was already received.');
            if (['CANCELLED'].includes(po.rows[0].status))
                throw new pool_1.HttpError(409, 'Cancelled purchase orders cannot be received.');
            const items = await uow.sql(`SELECT * FROM purchase_order_items WHERE purchase_order_id=$1 AND tenant_id=$2`, [poId, tenantId]);
            for (const item of items.rows) {
                const remaining = Number(item.qty_ordered) - Number(item.qty_received);
                if (remaining <= 0)
                    continue;
                await uow.products.createInventoryLevel(po.rows[0].branch_id, item.product_id, remaining);
                await uow.sql(`UPDATE purchase_order_items SET qty_received=qty_received+$1 WHERE id=$2`, [remaining, item.id]);
                await uow.sql(`INSERT INTO inventory_movements
             (tenant_id, branch_id, product_id, qty_delta, reason, reference_id, user_id, note)
           VALUES ($1,$2,$3,$4,'PURCHASE',$5,$6,$7)`, [tenantId, po.rows[0].branch_id, item.product_id, remaining, poId, userId, `Received ${po.rows[0].po_number}`]);
            }
            await uow.sql(`UPDATE purchase_orders SET status='RECEIVED', received_at=NOW(), updated_at=NOW()
         WHERE id=$1 AND tenant_id=$2`, [poId, tenantId]);
            await uow.audit.append({
                tenantId, userId, actionType: 'PURCHASE_ORDER_RECEIVED',
                entityId: poId, payloadSnapshot: { poNumber: po.rows[0].po_number },
            });
            return { id: poId, status: 'RECEIVED' };
        });
    }
    // ── Promotions ─────────────────────────────────────────────
    static async listPromotions(tenantId) {
        const r = await (0, pool_1.platformQuery)('SELECT * FROM promotions WHERE tenant_id=$1 ORDER BY created_at DESC', [tenantId]);
        return r.rows;
    }
    static async createPromotion(tenantId, userId, input) {
        const name = String(input.name || '').trim();
        if (name.length < 2)
            throw new pool_1.HttpError(400, 'Promotion name is required.');
        const type = String(input.type || 'PERCENTAGE').toUpperCase();
        if (!['PERCENTAGE', 'FIXED', 'BOGO'].includes(type))
            throw new pool_1.HttpError(400, 'Invalid promotion type.');
        const value = Number(input.value);
        if (!Number.isFinite(value) || value < 0)
            throw new pool_1.HttpError(400, 'Promotion value is invalid.');
        const r = await (0, pool_1.platformQuery)(`INSERT INTO promotions (tenant_id, name, type, value, starts_at, ends_at, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [tenantId, name, type, value, input.startsAt || null, input.endsAt || null, input.isActive !== false]);
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'PROMOTION_CREATED', entityId: r.rows[0].id, payload: { name, type, value }, context: 'TENANT',
        });
        return r.rows[0];
    }
    static async setPromotionActive(tenantId, userId, promotionId, isActive) {
        if (!(0, pool_1.isUuid)(promotionId))
            throw new pool_1.HttpError(400, 'Invalid promotion id.');
        const r = await (0, pool_1.platformQuery)(`UPDATE promotions SET is_active=$1 WHERE id=$2 AND tenant_id=$3 RETURNING *`, [!!isActive, promotionId, tenantId]);
        if (!r.rows[0])
            throw new pool_1.HttpError(404, 'Promotion not found.');
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'PROMOTION_UPDATED', entityId: promotionId, payload: { isActive: !!isActive }, context: 'TENANT',
        });
        return r.rows[0];
    }
    // ── Reports ────────────────────────────────────────────────
    static async report(tenantId, filters) {
        const branchId = filters.branchId && filters.branchId !== 'ALL' ? filters.branchId : null;
        const range = ['TODAY', 'WEEK', 'MONTH', 'YEAR'].includes(String(filters.range)) ? String(filters.range) : 'MONTH';
        const intervalSql = range === 'TODAY' ? 'date_trunc(\'day\', NOW())'
            : range === 'WEEK' ? "NOW() - INTERVAL '7 days'"
                : range === 'YEAR' ? "NOW() - INTERVAL '1 year'"
                    : "NOW() - INTERVAL '30 days'";
        const params = [tenantId];
        let where = `o.tenant_id=$1 AND o.order_state='COMPLETED' AND o.created_at >= ${intervalSql}`;
        if (branchId) {
            where += ' AND o.branch_id=$2';
            params.push(branchId);
        }
        const [totals, methods, top, staff, daily, low] = await Promise.all([
            (0, pool_1.platformQuery)(`SELECT COUNT(*)::int AS orders, COALESCE(SUM(subtotal),0)::numeric AS subtotal,
                COALESCE(SUM(discount_total),0)::numeric AS discounts,
                COALESCE(SUM(tax_total),0)::numeric AS tax,
                COALESCE(SUM(grand_total),0)::numeric AS revenue,
                COALESCE(AVG(grand_total),0)::numeric AS avg_order
         FROM orders o WHERE ${where}`, params),
            (0, pool_1.platformQuery)(`SELECT o.payment_method AS method, COUNT(*)::int AS count, COALESCE(SUM(o.grand_total),0)::numeric AS amount
         FROM orders o WHERE ${where} GROUP BY o.payment_method ORDER BY amount DESC`, params),
            (0, pool_1.platformQuery)(`SELECT li.product_name AS name, li.sku, SUM(li.qty)::int AS qty, SUM(li.line_total)::numeric AS revenue
         FROM order_line_items li
         JOIN orders o ON o.id=li.order_id AND o.tenant_id=li.tenant_id
         WHERE ${where.replace(/o\./g, 'o.')}
         GROUP BY li.product_name, li.sku ORDER BY revenue DESC LIMIT 10`, params),
            (0, pool_1.platformQuery)(`SELECT COALESCE(o.cashier_name,'Unknown') AS cashier, COUNT(*)::int AS orders,
                COALESCE(SUM(o.grand_total),0)::numeric AS revenue
         FROM orders o WHERE ${where} GROUP BY o.cashier_name ORDER BY revenue DESC LIMIT 10`, params),
            (0, pool_1.platformQuery)(`SELECT to_char(date_trunc('day', o.created_at),'YYYY-MM-DD') AS day,
                COUNT(*)::int AS orders, COALESCE(SUM(o.grand_total),0)::numeric AS revenue
         FROM orders o WHERE ${where}
         GROUP BY date_trunc('day', o.created_at) ORDER BY day`, params),
            (0, pool_1.platformQuery)(`SELECT p.name, p.sku, b.name AS branch_name, COALESCE(il.qty_on_hand,0)::int AS qty_on_hand,
                COALESCE(il.reorder_threshold,5)::int AS reorder_threshold,
                COALESCE(p.cost_price,0)::numeric AS cost_price
         FROM products p
         JOIN inventory_levels il ON il.product_id=p.id AND il.tenant_id=p.tenant_id
         JOIN branches b ON b.id=il.branch_id AND b.tenant_id=il.tenant_id
         WHERE p.tenant_id=$1 AND p.is_active=TRUE ${branchId ? 'AND il.branch_id=$2' : ''}
           AND COALESCE(il.qty_on_hand,0) <= COALESCE(il.reorder_threshold,5)
         ORDER BY qty_on_hand ASC LIMIT 20`, branchId ? [tenantId, branchId] : [tenantId]),
        ]);
        return {
            range,
            totals: totals.rows[0],
            paymentMethods: methods.rows,
            topProducts: top.rows,
            staffSales: staff.rows,
            daily: daily.rows,
            lowStock: low.rows,
        };
    }
    static async zReport(tenantId, userId, input) {
        const branchId = input.branchId && input.branchId !== 'ALL' ? input.branchId : null;
        const params = [tenantId];
        let where = `tenant_id=$1 AND order_state='COMPLETED' AND created_at >= date_trunc('day', NOW())`;
        if (branchId) {
            where += ' AND branch_id=$2';
            params.push(branchId);
        }
        const totals = await (0, pool_1.platformQuery)(`SELECT COALESCE(SUM(CASE WHEN payment_method='CASH' THEN grand_total ELSE 0 END),0)::numeric AS cash_sales,
              COALESCE(SUM(grand_total),0)::numeric AS gross_sales,
              COALESCE(SUM(tax_total),0)::numeric AS tax_collected,
              COUNT(*)::int AS orders
       FROM orders WHERE ${where}`, params);
        const counted = Number(input.countedCash);
        if (!Number.isFinite(counted) || counted < 0)
            throw new pool_1.HttpError(400, 'Counted cash must be a positive number.');
        const expectedCash = Number(totals.rows[0].cash_sales);
        const report = new CrmAndReportingService_1.EndOfDayZReport().generate(expectedCash, counted, Number(totals.rows[0].gross_sales), Number(totals.rows[0].tax_collected));
        await AuditService_1.AuditService.recordTenant(tenantId, {
            userId, actionType: 'Z_REPORT_GENERATED',
            payload: { branchId, expectedCash, counted, orders: totals.rows[0].orders }, context: 'TENANT',
        });
        return { ...report, orders: totals.rows[0].orders, branchId: branchId || 'ALL' };
    }
    static async audit(tenantId, limit = 100) {
        return AuditService_1.AuditService.listTenant(tenantId, limit);
    }
}
exports.ShopService = ShopService;
