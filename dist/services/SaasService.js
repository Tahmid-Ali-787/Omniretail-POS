"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SaasService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const PLAN_CONFIG = {
    BASIC: { maxBranches: 1, maxTerminals: 2, monthlyPriceUsd: 49 },
    PRO: { maxBranches: 5, maxTerminals: 10, monthlyPriceUsd: 149 },
    ENTERPRISE: { maxBranches: 999, maxTerminals: 999, monthlyPriceUsd: 499 },
};
const tenantStore = new Map();
class SaasService {
    static provisionTenant(businessName, vertical, tier = 'BASIC') {
        const templates = {
            ELECTRONICS: { tax: { default: 0.08, warranty: 0.05 }, footer: 'All serialized electronics include 1-Year Warranty.' },
            GAMING: { tax: { default: 0.08, used: 0.04 }, footer: 'Trade-ins eligible for instant Store Credit!' },
            APPAREL: { tax: { default: 0.06 }, footer: '30-Day Size Exchange with original tags.' },
            DEPARTMENT: { tax: { default: 0.08, grocery: 0.02 }, footer: 'Thank you for shopping with us!' },
        };
        const tpl = templates[vertical];
        const workspace = {
            tenantId: crypto_1.default.randomUUID(),
            businessName,
            vertical,
            tier,
            taxTemplate: tpl.tax,
            receiptFooter: tpl.footer,
            branches: [{ id: crypto_1.default.randomUUID(), name: 'Main Branch', terminals: 1 }],
            createdAt: new Date(),
        };
        tenantStore.set(workspace.tenantId, workspace);
        return workspace;
    }
    static addBranch(tenantId, branchName) {
        const tenant = tenantStore.get(tenantId);
        if (!tenant)
            throw new Error('Tenant not found.');
        const limits = PLAN_CONFIG[tenant.tier];
        if (tenant.branches.length >= limits.maxBranches) {
            throw new Error(`Plan limit reached: '${tenant.tier}' allows max ${limits.maxBranches} branch(es). Upgrade required.`);
        }
        const branch = { id: crypto_1.default.randomUUID(), name: branchName, terminals: 1 };
        tenant.branches.push(branch);
        return branch;
    }
    static getPlatformTelemetry() {
        const tenants = Array.from(tenantStore.values());
        const mrr = tenants.reduce((sum, t) => sum + PLAN_CONFIG[t.tier].monthlyPriceUsd, 0);
        return {
            activeTenants: tenants.length,
            monthlyRecurringRevenueUsd: mrr,
            totalBranches: tenants.reduce((sum, t) => sum + t.branches.length, 0),
        };
    }
}
exports.SaasService = SaasService;
