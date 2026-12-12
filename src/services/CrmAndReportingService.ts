export type LoyaltyTier = 'BRONZE' | 'SILVER' | 'GOLD';

interface CustomerWallet {
  customerId: string;
  points: number;
  tier: LoyaltyTier;
  storeCreditBalance: number;
  ledger: { id: string; type: 'CREDIT' | 'DEBIT'; amount: number; reason: string; timestamp: string }[];
}

const wallets = new Map<string, CustomerWallet>();

export abstract class ShiftReportTemplate {
  generate(expectedCash: number, countedCash: number, grossSales: number, taxCollected: number) {
    const variance = Number((countedCash - expectedCash).toFixed(2));
    return this.formatReport({ expectedCash, countedCash, variance, grossSales, taxCollected });
  }
  protected abstract formatReport(data: { expectedCash: number; countedCash: number; variance: number; grossSales: number; taxCollected: number }): Record<string, unknown>;
}

export class EndOfDayZReport extends ShiftReportTemplate {
  protected formatReport(data: { expectedCash: number; countedCash: number; variance: number; grossSales: number; taxCollected: number }) {
    return {
      reportType: 'END_OF_DAY_Z_REPORT',
      generatedAt: new Date().toISOString(),
      grossSales: data.grossSales,
      taxCollected: data.taxCollected,
      netSales: Number((data.grossSales - data.taxCollected).toFixed(2)),
      blindDrawerReconciliation: {
        expectedCash: data.expectedCash,
        physicalCount: data.countedCash,
        variance: data.variance,
        status: data.variance === 0 ? 'BALANCED' : data.variance > 0 ? 'OVERAGE' : 'SHORTAGE',
      },
    };
  }
}

export class CrmAndReportingService {
  static creditCustomerWallet(customerId: string, amount: number, reason: string) {
    const wallet = wallets.get(customerId) || { customerId, points: 0, tier: 'BRONZE' as LoyaltyTier, storeCreditBalance: 0, ledger: [] };
    wallet.storeCreditBalance = Number((wallet.storeCreditBalance + amount).toFixed(2));
    wallet.points += Math.floor(amount);
    wallet.tier = wallet.points >= 1000 ? 'GOLD' : wallet.points >= 300 ? 'SILVER' : 'BRONZE';
    wallet.ledger.push({ id: `LDG-${Date.now()}`, type: 'CREDIT', amount, reason, timestamp: new Date().toISOString() });
    wallets.set(customerId, wallet);
    return wallet;
  }

  static findDeadStock(items: { sku: string; name: string; lastSoldDaysAgo: number; qtyOnHand: number }[]) {
    return items.filter((i) => i.lastSoldDaysAgo >= 90 && i.qtyOnHand > 0);
  }

  static handleBopisWebhook(payload: { externalOrderId: string; platform: 'SHOPIFY' | 'WOOCOMMERCE'; branchId: string; skus: string[] }) {
    return { bopisId: `BOPIS-${Date.now()}`, ...payload, state: 'READY_FOR_PICKUP' };
  }
}
