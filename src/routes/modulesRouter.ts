import { Router } from 'express';
import { SaasService } from '../services/SaasService';
import { InventoryService } from '../services/InventoryService';
import { SplitPaymentService } from '../services/SplitPaymentService';
import { RmaService } from '../services/RmaService';
import { CrmAndReportingService, EndOfDayZReport } from '../services/CrmAndReportingService';
import { EscPosThermalPrinter } from '../infrastructure/hardware/HardwareAbstraction';

export const modulesRouter = Router();

modulesRouter.post('/saas/tenants', (req, res) => res.status(201).json(SaasService.provisionTenant(req.body.businessName, req.body.vertical, req.body.tier)));
modulesRouter.post('/saas/tenants/:tenantId/branches', (req, res) => {
  try { res.status(201).json(SaasService.addBranch(req.params.tenantId, req.body.name)); }
  catch (e: any) { res.status(403).json({ error: e.message }); }
});
modulesRouter.get('/saas/telemetry', (_req, res) => res.json(SaasService.getPlatformTelemetry()));

modulesRouter.post('/inventory/matrix', (req, res) => res.json(InventoryService.generateApparelMatrix(req.body)));
modulesRouter.post('/inventory/trade-in', (req, res) => res.json(InventoryService.evaluateTradeIn(req.body.sku, req.body.name, req.body.retailPrice, req.body.grade)));
modulesRouter.post('/inventory/label', (req, res) => res.type('text/plain').send(InventoryService.buildThermalLabelZpl(req.body.sku, req.body.name, Number(req.body.price))));

modulesRouter.post('/pos/split-payment', async (req, res) => {
  try { res.json(await SplitPaymentService.processSplitTenders(req.body.grandTotal, req.body.tenders)); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});
modulesRouter.post('/pos/rma', (req, res) => {
  try { res.json(RmaService.processReturn({ ...req.body, purchaseDate: new Date(req.body.purchaseDate) })); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});

modulesRouter.post('/crm/store-credit', (req, res) => res.json(CrmAndReportingService.creditCustomerWallet(req.body.customerId, Number(req.body.amount), req.body.reason)));
modulesRouter.post('/reports/z-report', (req, res) => res.json(new EndOfDayZReport().generate(req.body.expectedCash, req.body.countedCash, req.body.grossSales, req.body.taxCollected)));
modulesRouter.post('/integrations/bopis-webhook', (req, res) => res.json(CrmAndReportingService.handleBopisWebhook(req.body)));
modulesRouter.post('/hardware/kick-drawer', async (_req, res) => res.json(await new EscPosThermalPrinter().kickCashDrawer()));
