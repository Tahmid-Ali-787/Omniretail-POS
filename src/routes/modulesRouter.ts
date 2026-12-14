import { Router } from 'express';
import { InventoryService } from '../services/InventoryService';
import { SplitPaymentService } from '../services/SplitPaymentService';
import { RmaService } from '../services/RmaService';
import { EscPosThermalPrinter } from '../infrastructure/hardware/HardwareAbstraction';
import { authenticateJwt, requirePermission, requireTenantContext } from '../middleware/authMiddleware';
import { asyncHandler } from '../middleware/errorHandler';
import { HttpError } from '../infrastructure/db/pool';

/**
 * Pure domain utilities exposed to authenticated shop users only.
 * The previous in-memory SaaS provisioning and CRM wallet endpoints were
 * removed: shops, subscriptions and wallets are now persisted and managed by
 * the platform/shop services.
 */
export const modulesRouter = Router();

modulesRouter.use(authenticateJwt, requireTenantContext);

modulesRouter.post('/inventory/matrix', requirePermission('products.view'),
  asyncHandler(async (req, res) => {
    const { parentSku, name, basePrice } = req.body || {};
    const sizes = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
    const colors = Array.isArray(req.body?.colors) ? req.body.colors : [];
    if (!parentSku || !name) throw new HttpError(400, 'parentSku and name are required.');
    if (sizes.length > 20 || colors.length > 20) throw new HttpError(400, 'Too many size/colour combinations.');
    res.json(InventoryService.generateApparelMatrix({
      parentSku: String(parentSku), name: String(name),
      basePrice: Number(basePrice) || 0, sizes, colors,
    }));
  }));

modulesRouter.post('/inventory/trade-in', requirePermission('inventory.view'),
  asyncHandler(async (req, res) => {
    const { sku, name, grade } = req.body || {};
    if (!sku || !name) throw new HttpError(400, 'sku and name are required.');
    const allowedGrades = ['MINT', 'GOOD', 'REFURBISHED'] as const;
    type TradeInGrade = typeof allowedGrades[number];
    const normalized = String(grade || 'GOOD').toUpperCase() as TradeInGrade;
    if (!allowedGrades.includes(normalized)) throw new HttpError(400, 'grade must be MINT, GOOD or REFURBISHED.');
    res.json(InventoryService.evaluateTradeIn(
      String(sku), String(name), Number(req.body?.retailPrice), normalized
    ));
  }));

modulesRouter.post('/inventory/label', requirePermission('products.view'),
  asyncHandler(async (req, res) => {
    if (!req.body?.sku) throw new HttpError(400, 'sku is required.');
    res.type('text/plain').send(InventoryService.buildThermalLabelZpl(
      String(req.body.sku), String(req.body.name || ''), Number(req.body.price) || 0
    ));
  }));

modulesRouter.post('/pos/split-payment', requirePermission('pos.use'),
  asyncHandler(async (req, res) => {
    const grandTotal = Number(req.body?.grandTotal);
    if (!Number.isFinite(grandTotal) || grandTotal <= 0) throw new HttpError(400, 'grandTotal must be positive.');
    if (!Array.isArray(req.body?.tenders)) throw new HttpError(400, 'tenders must be an array.');
    res.json(await SplitPaymentService.processSplitTenders(grandTotal, req.body.tenders));
  }));

modulesRouter.post('/pos/rma', requirePermission('sales.refund'),
  asyncHandler(async (req, res) => {
    if (!req.body?.purchaseDate) throw new HttpError(400, 'purchaseDate is required.');
    const purchaseDate = new Date(req.body.purchaseDate);
    if (Number.isNaN(purchaseDate.getTime())) throw new HttpError(400, 'purchaseDate is invalid.');
    res.json(RmaService.processReturn({ ...req.body, purchaseDate }));
  }));

modulesRouter.post('/hardware/kick-drawer', requirePermission('pos.use'),
  asyncHandler(async (_req, res) => {
    res.json(await new EscPosThermalPrinter().kickCashDrawer());
  }));
