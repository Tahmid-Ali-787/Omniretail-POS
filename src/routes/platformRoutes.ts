import { Router } from 'express';
import { authenticateJwt, AuthRequest, requirePlatformAdmin } from '../middleware/authMiddleware';
import { asyncHandler } from '../middleware/errorHandler';
import { PlatformAdminService } from '../services/PlatformAdminService';
import { BillingService } from '../services/BillingService';

export const platformRouter = Router();

platformRouter.use(authenticateJwt, requirePlatformAdmin);

platformRouter.get('/dashboard', asyncHandler(async (_req, res) => {
  res.json(await PlatformAdminService.dashboard());
}));

platformRouter.get('/tenants', asyncHandler(async (req, res) => {
  res.json(await PlatformAdminService.listTenants({
    search: req.query.search as string,
    status: req.query.status as string,
    page: Number(req.query.page) || 1,
    limit: Number(req.query.limit) || 25,
  }));
}));

platformRouter.get('/tenants/:id', asyncHandler(async (req, res) => {
  res.json(await PlatformAdminService.getTenant(req.params.id));
}));

platformRouter.patch('/tenants/:id/status', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await PlatformAdminService.updateTenantStatus(
    req.auth!.userId,
    req.params.id,
    req.body?.status,
    req.body?.reason
  ));
}));

platformRouter.get('/subscriptions', asyncHandler(async (req, res) => {
  res.json(await PlatformAdminService.listSubscriptions({
    status: req.query.status as string,
    page: Number(req.query.page) || 1,
    limit: Number(req.query.limit) || 50,
  }));
}));

platformRouter.get('/payments', asyncHandler(async (req, res) => {
  res.json(await PlatformAdminService.listPayments({
    status: req.query.status as string,
    page: Number(req.query.page) || 1,
    limit: Number(req.query.limit) || 50,
  }));
}));

platformRouter.post('/payments/:id/verify', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await BillingService.verifyPayment(req.auth!.userId, req.params.id, 'VERIFY'));
}));

platformRouter.post('/payments/:id/reject', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await BillingService.verifyPayment(req.auth!.userId, req.params.id, 'REJECT', req.body?.reason));
}));

platformRouter.get('/analytics', asyncHandler(async (_req, res) => {
  res.json(await PlatformAdminService.analytics());
}));

platformRouter.get('/settings', asyncHandler(async (_req, res) => {
  res.json(await PlatformAdminService.getSettings());
}));

platformRouter.put('/settings', asyncHandler(async (req: AuthRequest, res) => {
  res.json(await PlatformAdminService.updateSettings(req.auth!.userId, req.body || {}));
}));

platformRouter.get('/audit-logs', asyncHandler(async (req, res) => {
  res.json({
    logs: await PlatformAdminService.auditLogs({
      action: req.query.action as string,
      tenantId: req.query.tenantId as string,
      limit: Number(req.query.limit) || 100,
      offset: Number(req.query.offset) || 0,
    }),
  });
}));

platformRouter.get('/me', asyncHandler(async (req: AuthRequest, res) => {
  res.json({
    user: { id: req.auth!.userId, email: req.auth!.email, name: req.auth!.name },
    role: req.auth!.role,
    context: req.auth!.context,
  });
}));
