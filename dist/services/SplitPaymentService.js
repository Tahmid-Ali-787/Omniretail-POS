"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SplitPaymentService = exports.GiftCardAdapter = void 0;
const PaymentAdapter_1 = require("../domain/adapter/PaymentAdapter");
class GiftCardAdapter {
    async charge(amount) {
        return { approved: true, transactionRef: `gc_${Date.now()}`, method: 'GIFT_CARD', amountCharged: amount };
    }
}
exports.GiftCardAdapter = GiftCardAdapter;
class SplitPaymentService {
    static async processSplitTenders(grandTotal, tenders) {
        let remaining = Number(grandTotal.toFixed(2));
        const receipts = [];
        for (const tender of tenders) {
            if (tender.amount <= 0)
                throw new Error('Tender amount must be positive.');
            const gateway = tender.method === 'CARD' ? new PaymentAdapter_1.StripeTerminalAdapter()
                : tender.method === 'GIFT_CARD' ? new GiftCardAdapter()
                    : new PaymentAdapter_1.CashDrawerAdapter();
            const result = await gateway.charge(tender.amount);
            if (!result.approved)
                throw new Error(`Tender failed for ${tender.method}`);
            receipts.push(result);
            remaining = Number((remaining - tender.amount).toFixed(2));
        }
        return remaining > 0
            ? { status: 'PARTIALLY_PAID', remainingBalance: remaining, receipts }
            : { status: 'COMPLETED', changeDue: Math.abs(remaining), receipts };
    }
}
exports.SplitPaymentService = SplitPaymentService;
