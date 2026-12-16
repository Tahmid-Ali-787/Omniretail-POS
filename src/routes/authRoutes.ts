import { Router } from 'express';
import { AuthService } from '../services/AuthService';
import { authenticateJwt, AuthRequest, requireTenantContext } from '../middleware/authMiddleware';
import { asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS, ROLE_PERMISSIONS } from '../config/permissions';

export const authRouter = Router();

const meta = (req: any) => ({
  ip: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress,
  userAgent: req.headers['user-agent'],
});

authRouter.post('/login', asyncHandler(async (req, res) => {
  const result = await AuthService.login(req.body?.email, req.body?.password, meta(req));
  res.json(result);
}));

authRouter.post('/register', asyncHandler(async (req, res) => {
  const result = await AuthService.register({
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

authRouter.post('/register-staff', asyncHandler(async (req, res) => {
  const result = await AuthService.registerStaffJoin({
    fullName: req.body?.fullName || req.body?.name,
    email: req.body?.email,
    password: req.body?.password,
    shopCode: req.body?.shopCode || req.body?.shopId,
    role: req.body?.role,
  }, meta(req));
  res.status(201).json(result);
}));

authRouter.get('/shop-lookup', asyncHandler(async (req, res) => {
  res.json(await AuthService.lookupShopByCode(String(req.query.code || req.query.shopCode || '')));
}));

authRouter.post('/join-shop', authenticateJwt, asyncHandler(async (req: AuthRequest, res) => {
  res.status(201).json(await AuthService.requestJoinForExistingUser({
    userId: req.auth!.userId,
    shopCode: req.body?.shopCode || req.body?.shopId,
    role: req.body?.role,
  }, meta(req)));
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const tokens = await AuthService.refresh(req.body?.refreshToken, meta(req));
  res.json(tokens);
}));

authRouter.post('/forgot-password', asyncHandler(async (req, res) => {
  res.json(await AuthService.forgotPassword(req.body?.email, meta(req)));
}));

authRouter.post('/reset-password', asyncHandler(async (req, res) => {
  res.json(await AuthService.resetPassword(req.body?.token, req.body?.password, meta(req)));
}));

authRouter.get('/me', authenticateJwt, asyncHandler(async (req: AuthRequest, res) => {
  res.json(await AuthService.me(req.auth!.userId));
}));

authRouter.post('/logout', authenticateJwt, asyncHandler(async (req: AuthRequest, res) => {
  res.json(await AuthService.logout(req.auth!.sessionId, req.auth!.userId, meta(req)));
}));

authRouter.post('/switch-context', authenticateJwt, asyncHandler(async (req: AuthRequest, res) => {
  const tenantId = req.body?.context === 'PLATFORM' ? null : req.body?.tenantId;
  res.json(await AuthService.switchContext(req.auth!.userId, req.auth!.sessionId, tenantId || null, meta(req)));
}));

authRouter.post('/verify-pin', authenticateJwt, requireTenantContext, asyncHandler(async (req: AuthRequest, res) => {
  const result = await AuthService.verifyManagerPin({
    tenantId: req.auth!.tenantId!,
    actorUserId: req.auth!.userId,
    managerEmail: req.body?.managerEmail,
    pin: req.body?.pin,
    actionType: req.body?.actionType || 'MANAGER_PIN_APPROVAL',
    payload: req.body?.payloadSnapshot || req.body?.payload || {},
    meta: meta(req),
  });
  res.json(result);
}));

authRouter.get('/permissions', authenticateJwt, (req: AuthRequest, res) => {
  res.json({
    permissions: req.auth!.permissions,
    allPermissions: PERMISSIONS,
    rolePermissions: ROLE_PERMISSIONS,
    role: req.auth!.role,
    context: req.auth!.context,
    tenantId: req.auth!.tenantId || null,
  });
});
