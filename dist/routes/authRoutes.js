"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const AuthService_1 = require("../services/AuthService");
const authMiddleware_1 = require("../middleware/authMiddleware");
const errorHandler_1 = require("../middleware/errorHandler");
const permissions_1 = require("../config/permissions");
exports.authRouter = (0, express_1.Router)();
const meta = (req) => ({
    ip: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress,
    userAgent: req.headers['user-agent'],
});
exports.authRouter.post('/login', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const result = await AuthService_1.AuthService.login(req.body?.email, req.body?.password, meta(req));
    res.json(result);
}));
exports.authRouter.post('/register', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const result = await AuthService_1.AuthService.register({
        shopName: req.body?.shopName,
        ownerName: req.body?.ownerName,
        email: req.body?.email,
        password: req.body?.password,
        phone: req.body?.phone,
        vertical: req.body?.vertical,
        interval: req.body?.interval,
    }, meta(req));
    res.status(201).json(result);
}));
exports.authRouter.post('/register-staff', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const result = await AuthService_1.AuthService.registerStaffJoin({
        fullName: req.body?.fullName || req.body?.name,
        email: req.body?.email,
        password: req.body?.password,
        shopCode: req.body?.shopCode || req.body?.shopId,
        role: req.body?.role,
    }, meta(req));
    res.status(201).json(result);
}));
exports.authRouter.get('/shop-lookup', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await AuthService_1.AuthService.lookupShopByCode(String(req.query.code || req.query.shopCode || '')));
}));
exports.authRouter.post('/join-shop', authMiddleware_1.authenticateJwt, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.status(201).json(await AuthService_1.AuthService.requestJoinForExistingUser({
        userId: req.auth.userId,
        shopCode: req.body?.shopCode || req.body?.shopId,
        role: req.body?.role,
    }, meta(req)));
}));
exports.authRouter.post('/refresh', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const tokens = await AuthService_1.AuthService.refresh(req.body?.refreshToken, meta(req));
    res.json(tokens);
}));
exports.authRouter.post('/forgot-password', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await AuthService_1.AuthService.forgotPassword(req.body?.email, meta(req)));
}));
exports.authRouter.post('/reset-password', (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await AuthService_1.AuthService.resetPassword(req.body?.token, req.body?.password, meta(req)));
}));
exports.authRouter.get('/me', authMiddleware_1.authenticateJwt, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await AuthService_1.AuthService.me(req.auth.userId));
}));
exports.authRouter.post('/logout', authMiddleware_1.authenticateJwt, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    res.json(await AuthService_1.AuthService.logout(req.auth.sessionId, req.auth.userId, meta(req)));
}));
exports.authRouter.post('/switch-context', authMiddleware_1.authenticateJwt, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const tenantId = req.body?.context === 'PLATFORM' ? null : req.body?.tenantId;
    res.json(await AuthService_1.AuthService.switchContext(req.auth.userId, req.auth.sessionId, tenantId || null, meta(req)));
}));
exports.authRouter.post('/verify-pin', authMiddleware_1.authenticateJwt, authMiddleware_1.requireTenantContext, (0, errorHandler_1.asyncHandler)(async (req, res) => {
    const result = await AuthService_1.AuthService.verifyManagerPin({
        tenantId: req.auth.tenantId,
        actorUserId: req.auth.userId,
        managerEmail: req.body?.managerEmail,
        pin: req.body?.pin,
        actionType: req.body?.actionType || 'MANAGER_PIN_APPROVAL',
        payload: req.body?.payloadSnapshot || req.body?.payload || {},
        meta: meta(req),
    });
    res.json(result);
}));
exports.authRouter.get('/permissions', authMiddleware_1.authenticateJwt, (req, res) => {
    res.json({
        permissions: req.auth.permissions,
        allPermissions: permissions_1.PERMISSIONS,
        rolePermissions: permissions_1.ROLE_PERMISSIONS,
        role: req.auth.role,
        context: req.auth.context,
        tenantId: req.auth.tenantId || null,
    });
});
