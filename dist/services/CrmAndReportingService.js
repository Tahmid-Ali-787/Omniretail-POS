"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CrmAndReportingService = exports.EndOfDayZReport = exports.ShiftReportTemplate = void 0;
const wallets = new Map();
class ShiftReportTemplate {
    generate(expectedCash, countedCash, grossSales, taxCollected) {
        const variance = Number((countedCash - expectedCash).toFixed(2));
        return this.formatReport({ expectedCash, countedCash, variance, grossSales, taxCollected });
    }
}
exports.ShiftReportTemplate = ShiftReportTemplate;
class EndOfDayZReport extends ShiftReportTemplate {
    formatReport(data) {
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
exports.EndOfDayZReport = EndOfDayZReport;
class CrmAndReportingService {
    static creditCustomerWallet(customerId, amount, reason) {
        const wallet = wallets.get(customerId) || { customerId, points: 0, tier: 'BRONZE', storeCreditBalance: 0, ledger: [] };
        wallet.storeCreditBalance = Number((wallet.storeCreditBalance + amount).toFixed(2));
        wallet.points += Math.floor(amount);
        wallet.tier = wallet.points >= 1000 ? 'GOLD' : wallet.points >= 300 ? 'SILVER' : 'BRONZE';
        wallet.ledger.push({ id: `LDG-${Date.now()}`, type: 'CREDIT', amount, reason, timestamp: new Date().toISOString() });
        wallets.set(customerId, wallet);
        return wallet;
    }
    static findDeadStock(items) {
        return items.filter((i) => i.lastSoldDaysAgo >= 90 && i.qtyOnHand > 0);
    }
    static handleBopisWebhook(payload) {
        return { bopisId: `BOPIS-${Date.now()}`, ...payload, state: 'READY_FOR_PICKUP' };
    }
}
exports.CrmAndReportingService = CrmAndReportingService;
