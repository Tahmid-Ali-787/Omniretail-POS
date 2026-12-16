import { Router } from 'express';
import {
  authenticateJwt, AuthRequest, requireActiveSubscription, requirePermission, requireTenantContext,
} from '../middleware/authMiddleware';
import { asyncHandler } from '../middleware/errorHandler';
import { UnitOfWork } from '../infrastructure/db/UnitOfWork';
import { HttpError, isUuid } from '../infrastructure/db/pool';
import { CheckoutService } from '../services/CheckoutFacade';
import { BarcodeService } from '../services/BarcodeService';
import { BillingService } from '../services/BillingService';
import { TenantService } from '../services/TenantService';
import { ShopService } from '../services/ShopService';
import { OrderEventBus, LoyaltyObserver, LowStockPOObserver } from '../domain/observer/OrderEventBus';
import { emitTenantEvent } from '../realtime/realtime';

const eventBus = new OrderEventBus();
eventBus.subscribe(new LoyaltyObserver());
eventBus.subscribe(new LowStockPOObserver());
const checkout = new CheckoutService(eventBus);

export const shopRouter = Router();

shopRouter.use(authenticateJwt, requireTenantContext);

const tenant = (req: AuthRequest) => req.auth!.tenantId!;
const actor = (req: AuthRequest) => ({ userId: req.auth!.userId, name: req.auth!.name, role: req.auth!.role });

/* ── Always-available account, billing and notification routes ── */
shopRouter.get('/shop/profile', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.profile(tenant(req)));
}));

shopRouter.get('/billing', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await BillingService.summary(tenant(req)));
}));

shopRouter.post('/billing/payments', requirePermission('billing.submit'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json(await BillingService.submitPayment(tenant(req), req.auth!.userId, {
    amount: req.body?.amount,
    method: req.body?.method,
    reference: req.body?.reference,
    note: req.body?.note,
    interval: req.body?.interval,
  }));
}));

shopRouter.get('/notifications', asyncHandler(async (req: AuthRequest, res) => {
  const rows = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.sql(
      `SELECT id, type, title, body, read_at, created_at FROM notifications
       WHERE tenant_id=$1 AND (user_id IS NULL OR user_id=$2)
       ORDER BY created_at DESC LIMIT 100`,
      [tenant(req), req.auth!.userId]
    )
  );
  res.json({ notifications: rows.rows });
}));

shopRouter.patch('/notifications/:id/read', asyncHandler(async (req: AuthRequest, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'Invalid notification id.');
  await UnitOfWork.execute(tenant(req), (uow) =>
    uow.sql(
      `UPDATE notifications SET read_at=NOW()
       WHERE id=$1 AND tenant_id=$2 AND (user_id IS NULL OR user_id=$3)`,
      [req.params.id, tenant(req), req.auth!.userId]
    )
  );
  res.json({ updated: true });
}));

/* Everything below requires a live subscription (grace period respected). */
shopRouter.use(requireActiveSubscription);

/* ── Branches ─────────────────────────────────────────────── */
shopRouter.get('/branches', requirePermission('branches.view'), asyncHandler(async (req: AuthRequest, res) => {
  const branches = await TenantService.listBranches(tenant(req), req.query.includeInactive === 'true');
  res.json({ branches });
}));

shopRouter.post('/branches', requirePermission('branches.create'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json(await TenantService.createBranch(tenant(req), req.auth!.userId, req.body || {}));
}));

shopRouter.patch('/branches/:id', requirePermission('branches.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.updateBranch(tenant(req), req.auth!.userId, req.params.id, req.body || {}));
}));

/* ── Products & inventory ─────────────────────────────────── */
async function defaultBranchId(tid: string): Promise<string | null> {
  const branches = await TenantService.listBranches(tid);
  return branches[0]?.id || null;
}

shopRouter.get('/products', requirePermission('products.view'), asyncHandler(async (req: AuthRequest, res) => {
  const tid = tenant(req);
  const branchId = (req.query.branchId as string) || (await defaultBranchId(tid));
  if (!branchId) return res.json({ branchId: null, products: [] });
  const products = await UnitOfWork.execute(tid, (uow) => uow.products.findByBranch(branchId));
  res.json({ tenantId: tid, branchId, products });
}));

shopRouter.post('/products', requirePermission('products.create'), asyncHandler(async (req: AuthRequest, res) => {
  const tid = tenant(req);
  const body = req.body || {};
  const sku = String(body.sku ?? body.SKU ?? body.productSku ?? '').trim();
  const name = String(body.name ?? body.productName ?? body.title ?? '').trim();
  if (!sku || !name) throw new HttpError(400, 'Product name and SKU are required.');
  if (sku.length > 80) throw new HttpError(400, 'SKU is too long.');
  const basePrice = Number(body.basePrice ?? body.price ?? body.sellingPrice) || 0;
  const costPrice = Number(body.costPrice ?? body.cost) || 0;
  if (basePrice < 0 || costPrice < 0) throw new HttpError(400, 'Prices cannot be negative.');
  const branchId = body.branchId && isUuid(body.branchId) ? body.branchId : await defaultBranchId(tid);

  const product = await UnitOfWork.execute(tid, async (uow) => {
    const created = await uow.products.createProduct({
      tenantId: tid,
      sku,
      barcode: body.barcode ? String(body.barcode).trim() : undefined,
      barcodeSource: body.barcodeSource,
      name,
      productType: String(body.productType || body.type || 'STANDARD').toUpperCase() as any,
      basePrice,
      costPrice,
      category: String(body.category || 'General').trim() || 'General',
      iconEmoji: String(body.iconEmoji || body.icon || '📦').trim() || '📦',
    });
    if (!created.barcode) {
      const barcode = await BarcodeService.assignToProduct(tid, created.id, null, 'INTERNAL', uow);
      created.barcode = barcode;
      created.barcodeSource = 'INTERNAL';
    }
    const stock = Math.max(0, Number(body.initialStock ?? body.stock ?? body.qty) || 0);
    if (branchId && stock > 0) {
      await uow.products.createInventoryLevel(branchId, created.id, stock);
      created.qtyOnHand = stock;
    }
    await uow.audit.append({
      tenantId: tid, userId: req.auth!.userId, actionType: 'PRODUCT_CREATED',
      entityId: created.id, payloadSnapshot: { sku: created.sku, name: created.name, basePrice },
    });
    return created;
  });
  res.status(201).json({ product });
}));

shopRouter.put('/products/:id', requirePermission('products.update'), asyncHandler(async (req: AuthRequest, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'Invalid product id.');
  for (const key of ['basePrice', 'costPrice']) {
    if (req.body[key] !== undefined && (!Number.isFinite(Number(req.body[key])) || Number(req.body[key]) < 0)) {
      throw new HttpError(400, `${key} must be a non-negative number.`);
    }
  }
  const updated = await UnitOfWork.execute(tenant(req), async (uow) => {
    const p = await uow.products.updateProduct(req.params.id, req.body);
    await uow.audit.append({
      tenantId: tenant(req), userId: req.auth!.userId, actionType: 'PRODUCT_UPDATED',
      entityId: req.params.id, payloadSnapshot: { changes: req.body },
    });
    return p;
  });
  res.json({ product: updated });
}));

shopRouter.delete('/products/:id', requirePermission('products.delete'), asyncHandler(async (req: AuthRequest, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'Invalid product id.');
  await UnitOfWork.execute(tenant(req), async (uow) => {
    await uow.products.archiveProduct(req.params.id);
    await uow.audit.append({
      tenantId: tenant(req), userId: req.auth!.userId, actionType: 'PRODUCT_ARCHIVED',
      entityId: req.params.id, payloadSnapshot: {},
    });
  });
  res.json({ archived: true });
}));

shopRouter.get('/products/:id/branch-stock', requirePermission('inventory.view'), asyncHandler(async (req: AuthRequest, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'Invalid product id.');
  const branchStock = await UnitOfWork.execute(tenant(req), (uow) => uow.products.getProductBranchStock(req.params.id));
  res.json({ productId: req.params.id, branchStock });
}));

shopRouter.post('/inventory/restock', requirePermission('inventory.adjust'), asyncHandler(async (req: AuthRequest, res) => {
  const { branchId, productId } = req.body || {};
  const qty = Math.floor(Number(req.body?.qty));
  if (!isUuid(branchId) || !isUuid(productId) || !Number.isFinite(qty) || qty < 1 || qty > 100000) {
    throw new HttpError(400, 'branchId, productId and a qty greater than zero are required.');
  }
  const result = await UnitOfWork.execute(tenant(req), async (uow) => {
    const branch = await uow.sql('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [branchId, tenant(req)]);
    if (!branch.rows[0]) throw new HttpError(400, 'Branch not found in this shop.');
    const out = await uow.products.restockProduct(branchId, productId, qty);
    await uow.sql(
      `INSERT INTO inventory_movements
         (tenant_id, branch_id, product_id, qty_delta, reason, user_id, note)
       VALUES ($1,$2,$3,$4,'RESTOCK',$5,$6)`,
      [tenant(req), branchId, productId, qty, req.auth!.userId, 'Manual restock']
    );
    await uow.audit.append({
      tenantId: tenant(req), userId: req.auth!.userId, actionType: 'INVENTORY_RESTOCKED',
      entityId: productId, payloadSnapshot: { branchId, qty, newQty: out.newQty },
    });
    return out;
  });
  res.json(result);
}));

shopRouter.get('/inventory/movements', requirePermission('inventory.view'), asyncHandler(async (req: AuthRequest, res) => {
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  const r = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.sql(
      `SELECT im.id, im.branch_id, b.name AS branch_name, im.product_id, p.name AS product_name,
              p.sku, im.qty_delta, im.reason, im.note, im.created_at
       FROM inventory_movements im
       JOIN branches b ON b.id=im.branch_id AND b.tenant_id=im.tenant_id
       JOIN products p ON p.id=im.product_id AND p.tenant_id=im.tenant_id
       WHERE im.tenant_id=$1 ORDER BY im.created_at DESC LIMIT $2`,
      [tenant(req), limit]
    )
  );
  res.json({ movements: r.rows });
}));

/* ── Barcodes ─────────────────────────────────────────────── */
shopRouter.get('/barcode/stats', requirePermission('barcodes.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await UnitOfWork.execute(tenant(req), (uow) => uow.barcodes.getBarcodeStats()));
}));

shopRouter.get('/barcode/products', requirePermission('barcodes.view'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = (req.query.branchId as string) || (await defaultBranchId(tenant(req)));
  if (!branchId) return res.json({ products: [] });
  const products = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.products.findAllWithBarcodeInfo({
      search: req.query.search as string,
      source: req.query.source as string,
      category: req.query.category as string,
      branchId,
      stockStatus: req.query.stockStatus as string,
      page: Number(req.query.page) || 1,
      limit: Math.min(Number(req.query.limit) || 100, 200),
    })
  );
  res.json({ products });
}));

shopRouter.put('/barcode/update', requirePermission('barcodes.manage'), asyncHandler(async (req: AuthRequest, res) => {
  const { productId, barcode, source } = req.body || {};
  if (!isUuid(productId) || !barcode) throw new HttpError(400, 'productId and barcode are required.');
  const finalBarcode = await UnitOfWork.execute(tenant(req), async (uow) => {
    const val = await BarcodeService.validateBarcode(String(barcode), uow, productId);
    if (!val.valid) throw new HttpError(400, val.reason || 'Invalid barcode.');
    await uow.products.assignBarcode(productId, String(barcode).trim(), String(source || 'MANUAL'));
    await uow.audit.append({
      tenantId: tenant(req), userId: req.auth!.userId, actionType: 'BARCODE_UPDATED',
      entityId: productId, payloadSnapshot: { barcode: String(barcode).trim(), source: source || 'MANUAL' },
    });
    return String(barcode).trim();
  });
  res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
}));

shopRouter.post('/barcode/regenerate', requirePermission('barcodes.manage'), asyncHandler(async (req: AuthRequest, res) => {
  const { productId } = req.body || {};
  if (!isUuid(productId)) throw new HttpError(400, 'productId is required.');
  const barcode = await UnitOfWork.execute(tenant(req), (uow) =>
    BarcodeService.regenerateBarcode(tenant(req), productId, uow)
  );
  res.json({ barcode, source: 'INTERNAL' });
}));

shopRouter.post('/barcode/generate', requirePermission('barcodes.manage'), asyncHandler(async (req: AuthRequest, res) => {
  const { productId } = req.body || {};
  if (!isUuid(productId)) throw new HttpError(400, 'productId is required.');
  const barcode = await UnitOfWork.execute(tenant(req), (uow) =>
    BarcodeService.assignToProduct(tenant(req), productId, null, 'INTERNAL', uow)
  );
  res.json({ barcode, source: 'INTERNAL' });
}));

shopRouter.post('/barcode/generate-bulk', requirePermission('barcodes.manage'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await BarcodeService.migrateExistingProducts(tenant(req)));
}));

shopRouter.post('/barcode/assign', requirePermission('barcodes.manage'), asyncHandler(async (req: AuthRequest, res) => {
  const { productId, barcode, source } = req.body || {};
  if (!isUuid(productId) || !barcode) throw new HttpError(400, 'productId and barcode are required.');
  const finalBarcode = await UnitOfWork.execute(tenant(req), (uow) =>
    BarcodeService.assignToProduct(
      tenant(req), productId, String(barcode),
      String(source || 'MANUAL').toUpperCase() as 'INTERNAL' | 'MANUFACTURER' | 'MANUAL', uow
    )
  );
  res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
}));

shopRouter.get('/barcode/lookup/:value', requirePermission('products.view'), asyncHandler(async (req: AuthRequest, res) => {
  const branchId = (req.query.branchId as string) || (await defaultBranchId(tenant(req)));
  if (!branchId) throw new HttpError(400, 'No branch configured.');
  const product = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.products.findByBarcode(req.params.value, branchId)
  );
  if (!product) throw new HttpError(404, 'Product not found for this barcode.');
  res.json({ product });
}));

/* ── Sales ────────────────────────────────────────────────── */
shopRouter.get('/orders', requirePermission('sales.view'), asyncHandler(async (req: AuthRequest, res) => {
  const orders = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.orders.findAll({
      branchId: req.query.branchId as string,
      search: req.query.search as string,
      dateRange: req.query.dateRange as string,
      paymentMethod: req.query.paymentMethod as string,
      limit: Math.min(Number(req.query.limit) || 200, 500),
    })
  );
  res.json({ orders });
}));

shopRouter.get('/orders/:id', requirePermission('sales.view'), asyncHandler(async (req: AuthRequest, res) => {
  if (!isUuid(req.params.id)) throw new HttpError(400, 'Invalid order id.');
  const summary = await UnitOfWork.execute(tenant(req), async (uow) => {
    const o = await uow.orders.findSummary(req.params.id);
    if (!o) throw new HttpError(404, 'Order not found.');
    return o;
  });
  res.json({ order: summary });
}));

shopRouter.get('/dashboard', requirePermission('reports.view'), asyncHandler(async (req: AuthRequest, res) => {
  const data = await UnitOfWork.execute(tenant(req), (uow) =>
    uow.orders.getDashboard(req.query.branchId as string)
  );
  res.json(data);
}));

shopRouter.post('/checkout', requirePermission('pos.use', 'sales.create'), asyncHandler(async (req: AuthRequest, res) => {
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
    emitTenantEvent(tenant(req), 'sale.completed', {
      orderId: result.order.id,
      grandTotal: result.order.grandTotal,
      branchId: result.order.branchId,
      at: new Date().toISOString(),
    });
  }
  res.json(result);
}));

/* ── Customers, suppliers, purchases, promotions ──────────── */
shopRouter.get('/customers', requirePermission('customers.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({
    customers: await ShopService.listCustomers(tenant(req), {
      search: req.query.search as string,
      tier: req.query.tier as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 100,
    }),
  });
}));

shopRouter.post('/customers', requirePermission('customers.create'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json({ customer: await ShopService.createCustomer(tenant(req), req.auth!.userId, req.body || {}) });
}));

shopRouter.patch('/customers/:id', requirePermission('customers.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ customer: await ShopService.updateCustomer(tenant(req), req.auth!.userId, req.params.id, req.body || {}) });
}));

shopRouter.post('/customers/:id/wallet', requirePermission('customers.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await ShopService.creditWallet(
    tenant(req), req.auth!.userId, req.params.id, Number(req.body?.amount), String(req.body?.reason || '')
  ));
}));

shopRouter.get('/suppliers', requirePermission('suppliers.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ suppliers: await ShopService.listSuppliers(tenant(req), req.query.search as string) });
}));

shopRouter.post('/suppliers', requirePermission('suppliers.create'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json({ supplier: await ShopService.createSupplier(tenant(req), req.auth!.userId, req.body || {}) });
}));

shopRouter.get('/purchases', requirePermission('purchases.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ purchaseOrders: await ShopService.listPurchaseOrders(tenant(req), req.query.status as string) });
}));

shopRouter.post('/purchases', requirePermission('purchases.create'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json({ purchaseOrder: await ShopService.createPurchaseOrder(tenant(req), req.auth!.userId, req.body || {}) });
}));

shopRouter.post('/purchases/:id/receive', requirePermission('purchases.receive'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await ShopService.receivePurchaseOrder(tenant(req), req.auth!.userId, req.params.id));
}));

shopRouter.get('/promotions', requirePermission('promotions.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ promotions: await ShopService.listPromotions(tenant(req)) });
}));

shopRouter.post('/promotions', requirePermission('promotions.manage'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json({ promotion: await ShopService.createPromotion(tenant(req), req.auth!.userId, req.body || {}) });
}));

shopRouter.patch('/promotions/:id', requirePermission('promotions.manage'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ promotion: await ShopService.setPromotionActive(
    tenant(req), req.auth!.userId, req.params.id, !!req.body?.isActive
  ) });
}));

/* ── Employees, settings, reports, audit ──────────────────── */
shopRouter.get('/employees', requirePermission('employees.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ employees: await TenantService.listEmployees(tenant(req)) });
}));

shopRouter.post('/employees', requirePermission('employees.create'), asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json(await TenantService.createEmployee(
    tenant(req), { userId: req.auth!.userId, role: req.auth!.role }, req.body || {}
  ));
}));

shopRouter.patch('/employees/:id', requirePermission('employees.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.updateEmployee(
    tenant(req), { userId: req.auth!.userId, role: req.auth!.role }, req.params.id, req.body || {}
  ));
}));

shopRouter.post('/employees/:id/approve', requirePermission('employees.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.setMembershipStatus(
    tenant(req), { userId: req.auth!.userId, role: req.auth!.role }, req.params.id, 'ACTIVE', req.body?.branchId || null
  ));
}));

shopRouter.post('/employees/:id/reject', requirePermission('employees.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.setMembershipStatus(
    tenant(req), { userId: req.auth!.userId, role: req.auth!.role }, req.params.id, 'REJECTED'
  ));
}));

shopRouter.post('/employees/:id/suspend', requirePermission('employees.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await TenantService.setMembershipStatus(
    tenant(req), { userId: req.auth!.userId, role: req.auth!.role }, req.params.id, 'SUSPENDED'
  ));
}));

shopRouter.get('/shop/settings', requirePermission('settings.view'), asyncHandler(async (req: AuthRequest, res) => {
  const profile = await TenantService.profile(tenant(req));
  res.json({ settings: profile.settings, tenant: profile.tenant });
}));

shopRouter.put('/shop/settings', requirePermission('settings.update'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ settings: await TenantService.updateSettings(tenant(req), req.auth!.userId, req.body || {}) });
}));

shopRouter.get('/reports', requirePermission('reports.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await ShopService.report(tenant(req), {
    branchId: req.query.branchId as string,
    range: req.query.range as string,
  }));
}));

shopRouter.post('/reports/z-report', requirePermission('reports.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json(await ShopService.zReport(tenant(req), req.auth!.userId, {
    branchId: req.body?.branchId,
    countedCash: Number(req.body?.countedCash),
  }));
}));

shopRouter.get('/audit-logs', requirePermission('audit.view'), asyncHandler(async (req: AuthRequest, res) => {
  res.json({ logs: await ShopService.audit(tenant(req), Number(req.query.limit) || 100) });
}));
