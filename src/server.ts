import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { OrderEventBus, LoyaltyObserver, LowStockPOObserver } from './domain/observer/OrderEventBus';
import { CheckoutFacade } from './services/CheckoutFacade';
import { ExtendedWarrantyDecorator, GiftWrapDecorator } from './domain/decorator/SaleItemDecorator';
import { LineItem, Order } from './domain/types';
import { UnitOfWork } from './infrastructure/db/UnitOfWork';
import { AuthService } from './services/AuthService';
import { JwtService } from './infrastructure/security/JwtService';
import { authenticateJwt, AuthRequest, requireRole } from './middleware/authMiddleware';
import { modulesRouter } from './routes/modulesRouter';
import { BarcodeService } from './services/BarcodeService';

dotenv.config();

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Extract tenant ID from header on every request (JWT middleware overrides if present)
app.use((req: AuthRequest, _res, next) => {
  if (!req.tenantId) req.tenantId = req.header('x-tenant-id');
  next();
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

app.post('/api/v1/auth/login', (req, res) => {
  try { res.json(AuthService.login(req.body.email, req.body.password)); }
  catch (err: any) { res.status(401).json({ error: err.message }); }
});

app.post('/api/v1/auth/refresh', (req, res) => {
  try { res.json(JwtService.rotateRefreshToken(req.body.refreshToken)); }
  catch (err: any) { res.status(401).json({ error: err.message }); }
});

app.post('/api/v1/auth/verify-pin', authenticateJwt, async (req: AuthRequest, res) => {
  try {
    const tenantId = req.tenantId!;
    const useDb = UUID_REGEX.test(tenantId) && process.env.USE_DB !== 'false';
    const result = await AuthService.verifyManagerPin({
      tenantId,
      actorUserId: req.user!.userId,
      managerEmail: req.body.managerEmail || 'manager@omniretail.demo',
      pin: String(req.body.pin || ''),
      actionType: req.body.actionType || 'MANUAL_DISCOUNT_OVERRIDE',
      payloadSnapshot: req.body.payloadSnapshot || {},
      persistAudit: useDb,
    });
    res.json(result);
  } catch (err: any) { res.status(403).json({ error: err.message }); }
});

app.get('/api/v1/audit-logs', authenticateJwt, requireRole('SUPER_ADMIN', 'TENANT_OWNER', 'STORE_MANAGER'), async (req: AuthRequest, res) => {
  try { res.json({ tenantId: req.tenantId, logs: await UnitOfWork.execute(req.tenantId!, (uow) => uow.audit.findRecent(50)) }); }
  catch (err: any) { res.status(500).json({ error: err.message }); }
});

app.use('/api/v1', modulesRouter);

// Barcode image is a public resource (loaded via <img> tags which can't send custom headers)
app.get('/api/v1/barcode/image/:value', (req: AuthRequest, res) => {
  const value = req.params.value;
  const width = Number(req.query.width) || 200;
  const height = Number(req.query.height) || 80;
  const showText = req.query.text !== 'false';
  try {
    const svg = BarcodeService.generateBarcodeSVG(value, { width, height, showText });
    res.type('image/svg+xml').send(svg);
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

app.use('/api/v1', (req: AuthRequest, _res, next) => {
  const tenantId = req.tenantId || req.header('x-tenant-id');
  if (!tenantId) return _res.status(401).json({ error: 'Missing x-tenant-id header or Bearer JWT' });
  req.tenantId = tenantId;
  next();
});

const eventBus = new OrderEventBus();
eventBus.subscribe(new LoyaltyObserver());
eventBus.subscribe(new LowStockPOObserver());
const checkoutFacade = new CheckoutFacade(eventBus);

app.get('/api/v1/branches', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try {
    const branches = await UnitOfWork.execute(tenantId, (uow) => uow.products.getBranches());
    res.json({ branches });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

app.get('/api/v1/products', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const branchId = (req.query.branchId as string) || '22222222-2222-2222-2222-222222222222';
  try { res.json({ tenantId, branchId, products: await UnitOfWork.execute(tenantId, (uow) => uow.products.findByBranch(branchId)) }); }
  catch (err: any) { res.status(500).json({ error: 'Database query failed: ' + err.message }); }
});

app.get('/api/v1/orders', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const branchId = req.query.branchId as string;
  const search = req.query.search as string;
  const dateRange = req.query.dateRange as string;
  const paymentMethod = req.query.paymentMethod as string;
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  try {
    res.json({
      orders: await UnitOfWork.execute(tenantId, (uow) =>
        uow.orders.findAll({ branchId, search, dateRange, paymentMethod, limit })
      )
    });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

app.get('/api/v1/dashboard', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const branchId = req.query.branchId as string;
  try { res.json(await UnitOfWork.execute(tenantId, (uow) => uow.orders.getDashboard(branchId))); }
  catch (err: any) { res.status(500).json({ error: err.message }); }
});

app.post('/api/v1/inventory/restock', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { branchId, productId, qty } = req.body;
  if (!branchId || !productId || !qty || Number(qty) < 1)
    return res.status(400).json({ error: 'branchId, productId, and qty (>0) are required' });
  try { res.json(await UnitOfWork.execute(tenantId, (uow) => uow.products.restockProduct(branchId, productId, Number(qty)))); }
  catch (err: any) { res.status(500).json({ error: err.message }); }
});

// ── Barcode API Endpoints ─────────────────────────────────────

// Get barcode stats (dashboard)
app.get('/api/v1/barcode/stats', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try { res.json(await UnitOfWork.execute(tenantId, (uow) => uow.barcodes.getBarcodeStats())); }
  catch (err: any) { res.status(500).json({ error: err.message }); }
});

// Get products with barcode info (paginated, filterable)
app.get('/api/v1/barcode/products', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try {
    const products = await UnitOfWork.execute(tenantId, (uow) =>
      uow.products.findAllWithBarcodeInfo({
        search: req.query.search as string,
        source: req.query.source as string,
        category: req.query.category as string,
        branchId: req.query.branchId as string,
        stockStatus: req.query.stockStatus as string,
        page: Number(req.query.page) || 1,
        limit: Math.min(Number(req.query.limit) || 100, 200),
      })
    );
    res.json({ products });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

// Update or manually change barcode with validation
app.put('/api/v1/barcode/update', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { productId, barcode, source } = req.body;
  if (!productId || !barcode) return res.status(400).json({ error: 'productId and barcode are required' });
  try {
    const finalBarcode = await UnitOfWork.execute(tenantId, async (uow) => {
      const val = await BarcodeService.validateBarcode(barcode, uow, productId);
      if (!val.valid) throw new Error(val.reason);
      await uow.products.assignBarcode(productId, barcode.trim(), source || 'MANUAL');
      return barcode.trim();
    });
    res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

// Regenerate internal Code 128 barcode
app.post('/api/v1/barcode/regenerate', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { productId } = req.body;
  if (!productId) return res.status(400).json({ error: 'productId is required' });
  try {
    const newBarcode = await UnitOfWork.execute(tenantId, (uow) =>
      BarcodeService.regenerateBarcode(tenantId, productId, uow)
    );
    res.json({ barcode: newBarcode, source: 'INTERNAL' });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

// Get multi-branch stock levels for a product
app.get('/api/v1/products/:id/branch-stock', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try {
    const branchStock = await UnitOfWork.execute(tenantId, (uow) =>
      uow.products.getProductBranchStock(req.params.id)
    );
    res.json({ productId: req.params.id, branchStock });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

// Update product details
app.put('/api/v1/products/:id', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try {
    const updated = await UnitOfWork.execute(tenantId, (uow) =>
      uow.products.updateProduct(req.params.id, req.body)
    );
    res.json({ product: updated });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

// Generate barcode for a single product
app.post('/api/v1/barcode/generate', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { productId } = req.body;
  if (!productId) return res.status(400).json({ error: 'productId is required' });
  try {
    const barcode = await UnitOfWork.execute(tenantId, (uow) =>
      BarcodeService.assignToProduct(tenantId, productId, null, 'INTERNAL', uow)
    );
    res.json({ barcode, source: 'INTERNAL' });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

// Bulk generate barcodes for products missing them
app.post('/api/v1/barcode/generate-bulk', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  try {
    const summary = await BarcodeService.migrateExistingProducts(tenantId);
    res.json(summary);
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

// Manually assign a barcode
app.post('/api/v1/barcode/assign', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { productId, barcode, source } = req.body;
  if (!productId || !barcode) return res.status(400).json({ error: 'productId and barcode are required' });
  try {
    const finalBarcode = await UnitOfWork.execute(tenantId, (uow) =>
      BarcodeService.assignToProduct(tenantId, productId, barcode, source || 'MANUAL', uow)
    );
    res.json({ barcode: finalBarcode, source: source || 'MANUAL' });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

// Lookup product by barcode (used by POS scanner)
app.get('/api/v1/barcode/lookup/:value', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const branchId = (req.query.branchId as string) || '22222222-2222-2222-2222-222222222222';
  try {
    const product = await UnitOfWork.execute(tenantId, (uow) =>
      uow.products.findByBarcode(req.params.value, branchId)
    );
    if (!product) return res.status(404).json({ error: 'Product not found for barcode: ' + req.params.value });
    res.json({ product });
  } catch (err: any) { res.status(500).json({ error: err.message }); }
});

// Create a new product (with auto-barcode)
app.post('/api/v1/products', async (req: AuthRequest, res) => {
  const tenantId = req.tenantId!;
  const { sku, name, productType, basePrice, costPrice, category, iconEmoji, barcode, barcodeSource, branchId, initialStock } = req.body;
  if (!sku || !name) return res.status(400).json({ error: 'sku and name are required' });
  try {
    const result = await UnitOfWork.execute(tenantId, async (uow) => {
      // Create the product
      const product = await uow.products.createProduct({
        tenantId,
        sku,
        barcode: barcode || undefined,
        barcodeSource: barcodeSource || undefined,
        name,
        productType: productType || 'STANDARD',
        basePrice: Number(basePrice) || 0,
        costPrice: Number(costPrice) || 0,
        category: category || 'General',
        iconEmoji: iconEmoji || '📦',
      });
      // Auto-generate barcode if none was provided
      if (!barcode) {
        const generatedBarcode = await BarcodeService.assignToProduct(tenantId, product.id, null, 'INTERNAL', uow);
        product.barcode = generatedBarcode;
        product.barcodeSource = 'INTERNAL';
      }
      // Create inventory level if branchId + initialStock provided
      const branch = branchId || '22222222-2222-2222-2222-222222222222';
      const stock = Number(initialStock) || 0;
      if (stock > 0) {
        await uow.products.createInventoryLevel(branch, product.id, stock);
        product.qtyOnHand = stock;
      }
      return product;
    });
    res.status(201).json({ product: result });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

app.post('/api/v1/checkout', async (req: AuthRequest, res) => {
  try {
    const tenantId = req.tenantId!;
    const useDb = UUID_REGEX.test(tenantId) && process.env.USE_DB !== 'false';
    const rawItems = Array.isArray(req.body.items) && req.body.items.length > 0
      ? req.body.items
      : [{ productId: '44444444-4444-4444-4444-444444444401', sku: 'PS5-001', name: 'PlayStation 5', unitPrice: 499.99, qty: 1 }];

    const items: LineItem[] = rawItems.map((raw: any) => {
      let item: LineItem = {
        productId: raw.productId || raw.sku,
        sku: raw.sku,
        name: raw.name,
        unitPrice: Number(raw.unitPrice),
        qty: Number(raw.qty || 1),
        serialNumber: raw.serialNumber,
        decorators: [...(raw.addWarranty ? ['ExtendedWarranty'] : []), ...(raw.addGiftWrap ? ['GiftWrap'] : [])],
        getPrice: () => Number(raw.unitPrice),
        getDescription: () => raw.serialNumber ? `${raw.name} [SN:${raw.serialNumber}]` : raw.name,
      };
      if (raw.addWarranty) item = new ExtendedWarrantyDecorator(item);
      if (raw.addGiftWrap) item = new GiftWrapDecorator(item);
      return item;
    });

    const branchId = (req.body.branchId && UUID_REGEX.test(req.body.branchId))
      ? req.body.branchId
      : '22222222-2222-2222-2222-222222222222';
    const cashierId = (req.user?.userId && UUID_REGEX.test(req.user.userId))
      ? req.user.userId
      : (req.body.cashierId && UUID_REGEX.test(req.body.cashierId))
        ? req.body.cashierId
        : '33333333-3333-3333-3333-333333333333';
    const customerId = (req.body.customerId && UUID_REGEX.test(req.body.customerId))
      ? req.body.customerId
      : undefined;

    const order: Order = {
      id: req.body.id || `ORD-${Date.now()}`,
      tenantId,
      branchId,
      cashierId,
      customerId,
      customerTier: req.body.customerTier || 'STANDARD',
      items,
      stateName: 'DRAFT',
      subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0,
      createdAt: new Date(),
    };

    const result = await checkoutFacade.processCheckout(order, req.body.paymentMethod || 'CARD', useDb);
    res.json({ persistedToDb: useDb, ...result });
  } catch (err: any) { res.status(400).json({ error: err.message }); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`OmniRetail POS running at http://localhost:${PORT}`));
