"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.modulesRouter = void 0;
const express_1 = require("express");
const InventoryService_1 = require("../services/InventoryService");
const SplitPaymentService_1 = require("../services/SplitPaymentService");
const RmaService_1 = require("../services/RmaService");
const HardwareAbstraction_1 = require("../infrastructure/hardware/HardwareAbstraction");
const authMiddleware_1 = require("../middleware/authMiddleware");
const errorHandler_1 = require("../middleware/errorHandler");
const pool_1 = require("../infrastructure/db/pool");
/**
 * Pure domain utilities exposed to authenticated shop users only.
 * The previous in-memory SaaS provisioning and CRM wallet endpoints were
 * removed: shops, subscriptions and wallets are now persisted and managed by
 * the platform/shop services.
 */
exports.modulesRouter = (0, express_1.Router)();
exports.modulesRouter.use(authMiddleware_1.authenticateJwt, authMiddleware_1.requireTenantContext);
exports.modulesRouter.post('/inventory/matrix', (0, authMiddleware_1.requirePermission)('products.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { parentSku, name, basePrice } = req.body || {};
    const sizes = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
    const colors = Array.isArray(req.body?.colors) ? req.body.colors : [];
    if (!parentSku || !name)
        throw new pool_1.HttpError(400, 'parentSku and name are required.');
    if (sizes.length > 20 || colors.length > 20)
        throw new pool_1.HttpError(400, 'Too many size/colour combinations.');
    res.json(InventoryService_1.InventoryService.generateApparelMatrix({
        parentSku: String(parentSku), name: String(name),
        basePrice: Number(basePrice) || 0, sizes, colors,
    }));
}));
exports.modulesRouter.post('/inventory/trade-in', (0, authMiddleware_1.requirePermission)('inventory.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const { sku, name, grade } = req.body || {};
    if (!sku || !name)
        throw new pool_1.HttpError(400, 'sku and name are required.');
    const allowedGrades = ['MINT', 'GOOD', 'REFURBISHED'];
    const normalized = String(grade || 'GOOD').toUpperCase();
    if (!allowedGrades.includes(normalized))
        throw new pool_1.HttpError(400, 'grade must be MINT, GOOD or REFURBISHED.');
    res.json(InventoryService_1.InventoryService.evaluateTradeIn(String(sku), String(name), Number(req.body?.retailPrice), normalized));
}));
exports.modulesRouter.post('/inventory/label', (0, authMiddleware_1.requirePermission)('products.view'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!req.body?.sku)
        throw new pool_1.HttpError(400, 'sku is required.');
    res.type('text/plain').send(InventoryService_1.InventoryService.buildThermalLabelZpl(String(req.body.sku), String(req.body.name || ''), Number(req.body.price) || 0));
}));
exports.modulesRouter.post('/pos/split-payment', (0, authMiddleware_1.requirePermission)('pos.use'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const grandTotal = Number(req.body?.grandTotal);
    if (!Number.isFinite(grandTotal) || grandTotal <= 0)
        throw new pool_1.HttpError(400, 'grandTotal must be positive.');
    if (!Array.isArray(req.body?.tenders))
        throw new pool_1.HttpError(400, 'tenders must be an array.');
    res.json(await SplitPaymentService_1.SplitPaymentService.processSplitTenders(grandTotal, req.body.tenders));
}));
exports.modulesRouter.post('/pos/rma', (0, authMiddleware_1.requirePermission)('sales.refund'), (0, errorHandler_1.asyncHandler)(async (req, res) => {
    if (!req.body?.purchaseDate)
        throw new pool_1.HttpError(400, 'purchaseDate is required.');
    const purchaseDate = new Date(req.body.purchaseDate);
    if (Number.isNaN(purchaseDate.getTime()))
        throw new pool_1.HttpError(400, 'purchaseDate is invalid.');
    res.json(RmaService_1.RmaService.processReturn({ ...req.body, purchaseDate }));
}));
exports.modulesRouter.post('/hardware/kick-drawer', (0, authMiddleware_1.requirePermission)('pos.use'), (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    res.json(await new HardwareAbstraction_1.EscPosThermalPrinter().kickCashDrawer());
}));
