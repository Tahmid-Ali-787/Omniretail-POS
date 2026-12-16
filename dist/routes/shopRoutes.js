"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shopRouter = void 0;
const express_1 = require("express");
const authMiddleware_1 = require("../middleware/authMiddleware");
const errorHandler_1 = require("../middleware/errorHandler");
const UnitOfWork_1 = require("../infrastructure/db/UnitOfWork");
const pool_1 = require("../infrastructure/db/pool");
const CheckoutFacade_1 = require("../services/CheckoutFacade");
const BarcodeService_1 = require("../services/BarcodeService");
const BillingService_1 = require("../services/BillingService");
const TenantService_1 = require("../services/TenantService");
const ShopService_1 = require("../services/ShopService");
const OrderEventBus_1 = require("../domain/observer/OrderEventBus");
const realtime_1 = require("../realtime/realtime");
const eventBus = new OrderEventBus_1.OrderEventBus();
eventBus.subscribe(new OrderEventBus_1.LoyaltyObserver());
eventBus.subscribe(new OrderEventBus_1.LowStockPOObserver());
const checkout = new CheckoutFacade_1.CheckoutService(eventBus);
exports.shopRouter = (0, express_1.Router)();
exports.shopRouter.use(authMiddleware_1.authenticateJwt, authMiddleware_1.requireTenantContext);
const tenant = (req) => req.auth.tenantId;
const actor = (req) => ({ userId: req.auth.userId, name: req.auth.name, role: req.auth.role });
/* ── Always-available account, billing and notification routes ── */
exports.shopRouter.get('/shop/profile', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.profile(tenant(req)));
}));
exports.shopRouter.get('/billing', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await BillingService_1.BillingService.summary(tenant(req)));
}));
exports.shopRouter.post('/billing/payments', (0, authMiddleware_1.requirePermission)('billing.submit'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json(await BillingService_1.BillingService.submitPayment(tenant(req), req.auth.userId, {
        amount: req.body?.amount,
        method: req.body?.method,
        reference: req.body?.reference,
        note: req.body?.note,
        interval: req.body?.interval,
    }));
}));
exports.shopRouter.get('/notifications', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const rows = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.sql(`SELECT id, type, title, body, read_at, created_at FROM notifications
       WHERE tenant_id=$1 AND (user_id IS NULL OR user_id=$2)
       ORDER BY created_at DESC LIMIT 100`, [tenant(req), req.auth.userId]));
    res.json({ notifications: rows.rows });
}));
exports.shopRouter.patch('/notifications/:id/read', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!(0, pool_1.isUuid)(req.params.id))
        throw new pool_1.HttpError(400, 'Invalid notification id.');
    await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.sql(`UPDATE notifications SET read_at=NOW()
       WHERE id=$1 AND tenant_id=$2 AND (user_id IS NULL OR user_id=$3)`, [req.params.id, tenant(req), req.auth.userId]));
    res.json({ updated: true });
}));
/* Everything below requires a live subscription (grace period respected). */
exports.shopRouter.use(authMiddleware_1.requireActiveSubscription);
/* ── Branches ─────────────────────────────────────────────── */
exports.shopRouter.get('/branches', (0, authMiddleware_1.requirePermission)('branches.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const branches = await TenantService_1.TenantService.listBranches(tenant(req), req.query.includeInactive === 'true');
    res.json({ branches });
}));
exports.shopRouter.post('/branches', (0, authMiddleware_1.requirePermission)('branches.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json(await TenantService_1.TenantService.createBranch(tenant(req), req.auth.userId, req.body || {}));
}));
exports.shopRouter.patch('/branches/:id', (0, authMiddleware_1.requirePermission)('branches.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.updateBranch(tenant(req), req.auth.userId, req.params.id, req.body || {}));
}));
/* ── Products & inventory ─────────────────────────────────── */
async function defaultBranchId(tid) {
    const branches = await TenantService_1.TenantService.listBranches(tid);
    return branches[0]?.id || null;
}
exports.shopRouter.get('/products', (0, authMiddleware_1.requirePermission)('products.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const tid = tenant(req);
    const branchId = req.query.branchId || (await defaultBranchId(tid));
    if (!branchId)
        return res.json({ branchId: null, products: [] });
    const products = await UnitOfWork_1.UnitOfWork.execute(tid, (uow) => uow.products.findByBranch(branchId));
    res.json({ tenantId: tid, branchId, products });
}));
exports.shopRouter.post('/products', (0, authMiddleware_1.requirePermission)('products.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const tid = tenant(req);
    const body = req.body || {};
    const sku = String(body.sku ?? body.SKU ?? body.productSku ?? '').trim();
    const name = String(body.name ?? body.productName ?? body.title ?? '').trim();
    if (!sku || !name)
        throw new pool_1.HttpError(400, 'Product name and SKU are required.');
    if (sku.length > 80)
        throw new pool_1.HttpError(400, 'SKU is too long.');
    const basePrice = Number(body.basePrice ?? body.price ?? body.sellingPrice) || 0;
    const costPrice = Number(body.costPrice ?? body.cost) || 0;
    if (basePrice < 0 || costPrice < 0)
        throw new pool_1.HttpError(400, 'Prices cannot be negative.');
    const branchId = body.branchId && (0, pool_1.isUuid)(body.branchId) ? body.branchId : await defaultBranchId(tid);
    const product = await UnitOfWork_1.UnitOfWork.execute(tid, async (uow) => {
        const created = await uow.products.createProduct({
            tenantId: tid,
            sku,
            barcode: body.barcode ? String(body.barcode).trim() : undefined,
            barcodeSource: body.barcodeSource,
            name,
            productType: String(body.productType || body.type || 'STANDARD').toUpperCase(),
            basePrice,
            costPrice,
            category: String(body.category || 'General').trim() || 'General',
            iconEmoji: String(body.iconEmoji || body.icon || '📦').trim() || '📦',
        });
        if (!created.barcode) {
            const barcode = await BarcodeService_1.BarcodeService.assignToProduct(tid, created.id, null, 'INTERNAL', uow);
            created.barcode = barcode;
            created.barcodeSource = 'INTERNAL';
        }
        const stock = Math.max(0, Number(body.initialStock ?? body.stock ?? body.qty) || 0);
        if (branchId && stock > 0) {
            await uow.products.createInventoryLevel(branchId, created.id, stock);
            created.qtyOnHand = stock;
        }
        await uow.audit.append({
            tenantId: tid, userId: req.auth.userId, actionType: 'PRODUCT_CREATED',
            entityId: created.id, payloadSnapshot: { sku: created.sku, name: created.name, basePrice },
        });
        return created;
    });
    res.status(201).json({ product });
}));
exports.shopRouter.put('/products/:id', (0, authMiddleware_1.requirePermission)('products.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!(0, pool_1.isUuid)(req.params.id))
        throw new pool_1.HttpError(400, 'Invalid product id.');
    for (const key of ['basePrice', 'costPrice']) {
        if (req.body[key] !== undefined && (!Number.isFinite(Number(req.body[key])) || Number(req.body[key]) < 0)) {
            throw new pool_1.HttpError(400, `${key} must be a non-negative number.`);
        }
    }
    const updated = await UnitOfWork_1.UnitOfWork.execute(tenant(req), async (uow) => {
        const p = await uow.products.updateProduct(req.params.id, req.body);
        await uow.audit.append({
            tenantId: tenant(req), userId: req.auth.userId, actionType: 'PRODUCT_UPDATED',
            entityId: req.params.id, payloadSnapshot: { changes: req.body },
        });
        return p;
    });
    res.json({ product: updated });
}));
exports.shopRouter.delete('/products/:id', (0, authMiddleware_1.requirePermission)('products.delete'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!(0, pool_1.isUuid)(req.params.id))
        throw new pool_1.HttpError(400, 'Invalid product id.');
    await UnitOfWork_1.UnitOfWork.execute(tenant(req), async (uow) => {
        await uow.products.archiveProduct(req.params.id);
        await uow.audit.append({
            tenantId: tenant(req), userId: req.auth.userId, actionType: 'PRODUCT_ARCHIVED',
            entityId: req.params.id, payloadSnapshot: {},
        });
    });
    res.json({ archived: true });
}));
exports.shopRouter.get('/products/:id/branch-stock', (0, authMiddleware_1.requirePermission)('inventory.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!(0, pool_1.isUuid)(req.params.id))
        throw new pool_1.HttpError(400, 'Invalid product id.');
    const branchStock = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.products.getProductBranchStock(req.params.id));
    res.json({ productId: req.params.id, branchStock });
}));
exports.shopRouter.post('/inventory/restock', (0, authMiddleware_1.requirePermission)('inventory.adjust'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { branchId, productId } = req.body || {};
    const qty = Math.floor(Number(req.body?.qty));
    if (!(0, pool_1.isUuid)(branchId) || !(0, pool_1.isUuid)(productId) || !Number.isFinite(qty) || qty < 1 || qty > 100000) {
        throw new pool_1.HttpError(400, 'branchId, productId and a qty greater than zero are required.');
    }
    const result = await UnitOfWork_1.UnitOfWork.execute(tenant(req), async (uow) => {
        const branch = await uow.sql('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [branchId, tenant(req)]);
        if (!branch.rows[0])
            throw new pool_1.HttpError(400, 'Branch not found in this shop.');
        const out = await uow.products.restockProduct(branchId, productId, qty);
        await uow.sql(`INSERT INTO inventory_movements
         (tenant_id, branch_id, product_id, qty_delta, reason, user_id, note)
       VALUES ($1,$2,$3,$4,'RESTOCK',$5,$6)`, [tenant(req), branchId, productId, qty, req.auth.userId, 'Manual restock']);
        await uow.audit.append({
            tenantId: tenant(req), userId: req.auth.userId, actionType: 'INVENTORY_RESTOCKED',
            entityId: productId, payloadSnapshot: { branchId, qty, newQty: out.newQty },
        });
        return out;
    });
    res.json(result);
}));
exports.shopRouter.get('/inventory/movements', (0, authMiddleware_1.requirePermission)('inventory.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 200, 500);
    const r = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.sql(`SELECT im.id, im.branch_id, b.name AS branch_name, im.product_id, p.name AS product_name,
              p.sku, im.qty_delta, im.reason, im.note, im.created_at
       FROM inventory_movements im
       JOIN branches b ON b.id=im.branch_id AND b.tenant_id=im.tenant_id
       JOIN products p ON p.id=im.product_id AND p.tenant_id=im.tenant_id
       WHERE im.tenant_id=$1 ORDER BY im.created_at DESC LIMIT $2`, [tenant(req), limit]));
    res.json({ movements: r.rows });
}));
/* ── Barcodes ─────────────────────────────────────────────── */
exports.shopRouter.get('/barcode/stats', (0, authMiddleware_1.requirePermission)('barcodes.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.barcodes.getBarcodeStats()));
}));
exports.shopRouter.get('/barcode/products', (0, authMiddleware_1.requirePermission)('barcodes.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const branchId = req.query.branchId || (await defaultBranchId(tenant(req)));
    if (!branchId)
        return res.json({ products: [] });
    const products = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.products.findAllWithBarcodeInfo({
        search: req.query.search,
        source: req.query.source,
        category: req.query.category,
        branchId,
        stockStatus: req.query.stockStatus,
        page: Number(req.query.page) || 1,
        limit: Math.min(Number(req.query.limit) || 100, 200),
    }));
    res.json({ products });
}));
exports.shopRouter.put('/barcode/update', (0, authMiddleware_1.requirePermission)('barcodes.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { productId, barcode, source } = req.body || {};
    if (!(0, pool_1.isUuid)(productId) || !barcode)
        throw new pool_1.HttpError(400, 'productId and barcode are required.');
    const finalBarcode = await UnitOfWork_1.UnitOfWork.execute(tenant(req), async (uow) => {
        const val = await BarcodeService_1.BarcodeService.validateBarcode(String(barcode), uow, productId);
        if (!val.valid)
            throw new pool_1.HttpError(400, val.reason || 'Invalid barcode.');
        await uow.products.assignBarcode(productId, String(barcode).trim(), String(source || 'MANUAL'));
        await uow.audit.append({
            tenantId: tenant(req), userId: req.auth.userId, actionType: 'BARCODE_UPDATED',
            entityId: productId, payloadSnapshot: { barcode: String(barcode).trim(), source: source || 'MANUAL' },
        });
        return String(barcode).trim();
    });
    res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
}));
exports.shopRouter.post('/barcode/regenerate', (0, authMiddleware_1.requirePermission)('barcodes.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { productId } = req.body || {};
    if (!(0, pool_1.isUuid)(productId))
        throw new pool_1.HttpError(400, 'productId is required.');
    const barcode = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => BarcodeService_1.BarcodeService.regenerateBarcode(tenant(req), productId, uow));
    res.json({ barcode, source: 'INTERNAL' });
}));
exports.shopRouter.post('/barcode/generate', (0, authMiddleware_1.requirePermission)('barcodes.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { productId } = req.body || {};
    if (!(0, pool_1.isUuid)(productId))
        throw new pool_1.HttpError(400, 'productId is required.');
    const barcode = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => BarcodeService_1.BarcodeService.assignToProduct(tenant(req), productId, null, 'INTERNAL', uow));
    res.json({ barcode, source: 'INTERNAL' });
}));
exports.shopRouter.post('/barcode/generate-bulk', (0, authMiddleware_1.requirePermission)('barcodes.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await BarcodeService_1.BarcodeService.migrateExistingProducts(tenant(req)));
}));
exports.shopRouter.post('/barcode/assign', (0, authMiddleware_1.requirePermission)('barcodes.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { productId, barcode, source } = req.body || {};
    if (!(0, pool_1.isUuid)(productId) || !barcode)
        throw new pool_1.HttpError(400, 'productId and barcode are required.');
    const finalBarcode = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => BarcodeService_1.BarcodeService.assignToProduct(tenant(req), productId, String(barcode), String(source || 'MANUAL').toUpperCase(), uow));
    res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
}));
exports.shopRouter.get('/barcode/lookup/:value', (0, authMiddleware_1.requirePermission)('products.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const branchId = req.query.branchId || (await defaultBranchId(tenant(req)));
    if (!branchId)
        throw new pool_1.HttpError(400, 'No branch configured.');
    const product = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.products.findByBarcode(req.params.value, branchId));
    if (!product)
        throw new pool_1.HttpError(404, 'Product not found for this barcode.');
    res.json({ product });
}));
/* ── Sales ────────────────────────────────────────────────── */
exports.shopRouter.get('/orders', (0, authMiddleware_1.requirePermission)('sales.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const orders = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.orders.findAll({
        branchId: req.query.branchId,
        search: req.query.search,
        dateRange: req.query.dateRange,
        paymentMethod: req.query.paymentMethod,
        limit: Math.min(Number(req.query.limit) || 200, 500),
    }));
    res.json({ orders });
}));
exports.shopRouter.get('/orders/:id', (0, authMiddleware_1.requirePermission)('sales.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!(0, pool_1.isUuid)(req.params.id))
        throw new pool_1.HttpError(400, 'Invalid order id.');
    const summary = await UnitOfWork_1.UnitOfWork.execute(tenant(req), async (uow) => {
        const o = await uow.orders.findSummary(req.params.id);
        if (!o)
            throw new pool_1.HttpError(404, 'Order not found.');
        return o;
    });
    res.json({ order: summary });
}));
exports.shopRouter.get('/dashboard', (0, authMiddleware_1.requirePermission)('reports.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const data = await UnitOfWork_1.UnitOfWork.execute(tenant(req), (uow) => uow.orders.getDashboard(req.query.branchId));
    res.json(data);
}));
exports.shopRouter.post('/checkout', (0, authMiddleware_1.requirePermission)('pos.use', 'sales.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const result = await checkout.checkout(tenant(req), actor(req), {
        branchId: req.body?.branchId,
        items: req.body?.items,
        customerId: req.body?.customerId,
        paymentMethod: req.body?.paymentMethod,
        idempotencyKey: req.body?.idempotencyKey,
        manualDiscountPercent: req.body?.manualDiscountPercent,
        approvalToken: req.body?.approvalToken,
        notes: req.body?.notes,
        cashTendered: req.body?.cashTendered,
    });
    if (result.order && !result.idempotentReplay) {
        (0, realtime_1.emitTenantEvent)(tenant(req), 'sale.completed', {
            orderId: result.order.id,
            grandTotal: result.order.grandTotal,
            branchId: result.order.branchId,
            at: new Date().toISOString(),
        });
    }
    res.json(result);
}));
/* ── Customers, suppliers, purchases, promotions ──────────── */
exports.shopRouter.get('/customers', (0, authMiddleware_1.requirePermission)('customers.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({
        customers: await ShopService_1.ShopService.listCustomers(tenant(req), {
            search: req.query.search,
            tier: req.query.tier,
            page: Number(req.query.page) || 1,
            limit: Number(req.query.limit) || 100,
        }),
    });
}));
exports.shopRouter.post('/customers', (0, authMiddleware_1.requirePermission)('customers.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json({ customer: await ShopService_1.ShopService.createCustomer(tenant(req), req.auth.userId, req.body || {}) });
}));
exports.shopRouter.patch('/customers/:id', (0, authMiddleware_1.requirePermission)('customers.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ customer: await ShopService_1.ShopService.updateCustomer(tenant(req), req.auth.userId, req.params.id, req.body || {}) });
}));
exports.shopRouter.post('/customers/:id/wallet', (0, authMiddleware_1.requirePermission)('customers.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await ShopService_1.ShopService.creditWallet(tenant(req), req.auth.userId, req.params.id, Number(req.body?.amount), String(req.body?.reason || '')));
}));
exports.shopRouter.get('/suppliers', (0, authMiddleware_1.requirePermission)('suppliers.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ suppliers: await ShopService_1.ShopService.listSuppliers(tenant(req), req.query.search) });
}));
exports.shopRouter.post('/suppliers', (0, authMiddleware_1.requirePermission)('suppliers.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json({ supplier: await ShopService_1.ShopService.createSupplier(tenant(req), req.auth.userId, req.body || {}) });
}));
exports.shopRouter.get('/purchases', (0, authMiddleware_1.requirePermission)('purchases.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ purchaseOrders: await ShopService_1.ShopService.listPurchaseOrders(tenant(req), req.query.status) });
}));
exports.shopRouter.post('/purchases', (0, authMiddleware_1.requirePermission)('purchases.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json({ purchaseOrder: await ShopService_1.ShopService.createPurchaseOrder(tenant(req), req.auth.userId, req.body || {}) });
}));
exports.shopRouter.post('/purchases/:id/receive', (0, authMiddleware_1.requirePermission)('purchases.receive'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await ShopService_1.ShopService.receivePurchaseOrder(tenant(req), req.auth.userId, req.params.id));
}));
exports.shopRouter.get('/promotions', (0, authMiddleware_1.requirePermission)('promotions.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ promotions: await ShopService_1.ShopService.listPromotions(tenant(req)) });
}));
exports.shopRouter.post('/promotions', (0, authMiddleware_1.requirePermission)('promotions.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json({ promotion: await ShopService_1.ShopService.createPromotion(tenant(req), req.auth.userId, req.body || {}) });
}));
exports.shopRouter.patch('/promotions/:id', (0, authMiddleware_1.requirePermission)('promotions.manage'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ promotion: await ShopService_1.ShopService.setPromotionActive(tenant(req), req.auth.userId, req.params.id, !!req.body?.isActive) });
}));
/* ── Employees, settings, reports, audit ──────────────────── */
exports.shopRouter.get('/employees', (0, authMiddleware_1.requirePermission)('employees.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ employees: await TenantService_1.TenantService.listEmployees(tenant(req)) });
}));
exports.shopRouter.post('/employees', (0, authMiddleware_1.requirePermission)('employees.create'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json(await TenantService_1.TenantService.createEmployee(tenant(req), { userId: req.auth.userId, role: req.auth.role }, req.body || {}));
}));
exports.shopRouter.patch('/employees/:id', (0, authMiddleware_1.requirePermission)('employees.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.updateEmployee(tenant(req), { userId: req.auth.userId, role: req.auth.role }, req.params.id, req.body || {}));
}));
exports.shopRouter.post('/employees/:id/approve', (0, authMiddleware_1.requirePermission)('employees.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.setMembershipStatus(tenant(req), { userId: req.auth.userId, role: req.auth.role }, req.params.id, 'ACTIVE', req.body?.branchId || null));
}));
exports.shopRouter.post('/employees/:id/reject', (0, authMiddleware_1.requirePermission)('employees.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.setMembershipStatus(tenant(req), { userId: req.auth.userId, role: req.auth.role }, req.params.id, 'REJECTED'));
}));
exports.shopRouter.post('/employees/:id/suspend', (0, authMiddleware_1.requirePermission)('employees.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await TenantService_1.TenantService.setMembershipStatus(tenant(req), { userId: req.auth.userId, role: req.auth.role }, req.params.id, 'SUSPENDED'));
}));
exports.shopRouter.get('/shop/settings', (0, authMiddleware_1.requirePermission)('settings.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const profile = await TenantService_1.TenantService.profile(tenant(req));
    res.json({ settings: profile.settings, tenant: profile.tenant });
}));
exports.shopRouter.put('/shop/settings', (0, authMiddleware_1.requirePermission)('settings.update'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ settings: await TenantService_1.TenantService.updateSettings(tenant(req), req.auth.userId, req.body || {}) });
}));
exports.shopRouter.get('/reports', (0, authMiddleware_1.requirePermission)('reports.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await ShopService_1.ShopService.report(tenant(req), {
        branchId: req.query.branchId,
        range: req.query.range,
    }));
}));
exports.shopRouter.post('/reports/z-report', (0, authMiddleware_1.requirePermission)('reports.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await ShopService_1.ShopService.zReport(tenant(req), req.auth.userId, {
        branchId: req.body?.branchId,
        countedCash: Number(req.body?.countedCash),
    }));
}));
exports.shopRouter.get('/audit-logs', (0, authMiddleware_1.requirePermission)('audit.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({ logs: await ShopService_1.ShopService.audit(tenant(req), Number(req.query.limit) || 100) });
}));
