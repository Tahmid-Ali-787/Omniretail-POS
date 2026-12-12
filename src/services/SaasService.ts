import crypto from 'crypto';

export type RetailVertical = 'ELECTRONICS' | 'GAMING' | 'APPAREL' | 'DEPARTMENT';
export type SubscriptionTier = 'BASIC' | 'PRO' | 'ENTERPRISE';

const PLAN_CONFIG: Record<SubscriptionTier, { maxBranches: number; maxTerminals: number; monthlyPriceUsd: number }> = {
  BASIC: { maxBranches: 1, maxTerminals: 2, monthlyPriceUsd: 49 },
  PRO: { maxBranches: 5, maxTerminals: 10, monthlyPriceUsd: 149 },
  ENTERPRISE: { maxBranches: 999, maxTerminals: 999, monthlyPriceUsd: 499 },
};

export interface TenantWorkspace {
  tenantId: string;
  businessName: string;
  vertical: RetailVertical;
  tier: SubscriptionTier;
  taxTemplate: Record<string, number>;
  receiptFooter: string;
  branches: { id: string; name: string; terminals: number }[];
  createdAt: Date;
}

const tenantStore = new Map<string, TenantWorkspace>();

export class SaasService {
  static provisionTenant(businessName: string, vertical: RetailVertical, tier: SubscriptionTier = 'BASIC'): TenantWorkspace {
    const templates: Record<RetailVertical, { tax: Record<string, number>; footer: string }> = {
      ELECTRONICS: { tax: { default: 0.08, warranty: 0.05 }, footer: 'All serialized electronics include 1-Year Warranty.' },
      GAMING: { tax: { default: 0.08, used: 0.04 }, footer: 'Trade-ins eligible for instant Store Credit!' },
      APPAREL: { tax: { default: 0.06 }, footer: '30-Day Size Exchange with original tags.' },
      DEPARTMENT: { tax: { default: 0.08, grocery: 0.02 }, footer: 'Thank you for shopping with us!' },
    };
    const tpl = templates[vertical];
    const workspace: TenantWorkspace = {
      tenantId: crypto.randomUUID(),
      businessName,
      vertical,
      tier,
      taxTemplate: tpl.tax,
      receiptFooter: tpl.footer,
      branches: [{ id: crypto.randomUUID(), name: 'Main Branch', terminals: 1 }],
      createdAt: new Date(),
    };
    tenantStore.set(workspace.tenantId, workspace);
    return workspace;
  }

  static addBranch(tenantId: string, branchName: string) {
    const tenant = tenantStore.get(tenantId);
    if (!tenant) throw new Error('Tenant not found.');
    const limits = PLAN_CONFIG[tenant.tier];
    if (tenant.branches.length >= limits.maxBranches) {
      throw new Error(`Plan limit reached: '${tenant.tier}' allows max ${limits.maxBranches} branch(es). Upgrade required.`);
    }
    const branch = { id: crypto.randomUUID(), name: branchName, terminals: 1 };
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
