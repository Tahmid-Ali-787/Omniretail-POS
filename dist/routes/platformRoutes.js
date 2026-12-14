"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformRouter = void 0;
const express_1 = require("express");
const authMiddleware_1 = require("../middleware/authMiddleware");
const errorHandler_1 = require("../middleware/errorHandler");
const PlatformAdminService_1 = require("../services/PlatformAdminService");
const BillingService_1 = require("../services/BillingService");
exports.platformRouter = (0, express_1.Router)();
exports.platformRouter.use(authMiddleware_1.authenticateJwt, authMiddleware_1.requirePlatformAdmin);
exports.platformRouter.get('/dashboard', (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.dashboard());
}));
exports.platformRouter.get('/tenants', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.listTenants({
        search: req.query.search,
        status: req.query.status,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
    }));
}));
exports.platformRouter.get('/tenants/:id', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.getTenant(req.params.id));
}));
exports.platformRouter.patch('/tenants/:id/status', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.updateTenantStatus(req.auth.userId, req.params.id, req.body?.status, req.body?.reason));
}));
exports.platformRouter.get('/subscriptions', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.listSubscriptions({
        status: req.query.status,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 50,
    }));
}));
exports.platformRouter.get('/payments', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.listPayments({
        status: req.query.status,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 50,
    }));
}));
exports.platformRouter.post('/payments/:id/verify', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await BillingService_1.BillingService.verifyPayment(req.auth.userId, req.params.id, 'VERIFY'));
}));
exports.platformRouter.post('/payments/:id/reject', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await BillingService_1.BillingService.verifyPayment(req.auth.userId, req.params.id, 'REJECT', req.body?.reason));
}));
exports.platformRouter.get('/analytics', (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.analytics());
}));
exports.platformRouter.get('/settings', (0, errorHandler_1.asyncHandler)(async (_req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.getSettings());
}));
exports.platformRouter.put('/settings', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await PlatformAdminService_1.PlatformAdminService.updateSettings(req.auth.userId, req.body || {}));
}));
exports.platformRouter.get('/audit-logs', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({
        logs: await PlatformAdminService_1.PlatformAdminService.auditLogs({
            action: req.query.action,
            tenantId: req.query.tenantId,
            limit: Number(req.query.limit) || 100,
            offset: Number(req.query.offset) || 0,
        }),
    });
}));
exports.platformRouter.get('/me', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json({
        user: { id: req.auth.userId, email: req.auth.email, name: req.auth.name },
        role: req.auth.role,
        context: req.auth.context,
    });
}));
