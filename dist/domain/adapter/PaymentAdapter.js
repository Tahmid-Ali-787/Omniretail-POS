"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CashDrawerAdapter = exports.StripeTerminalAdapter = void 0;
class StripeTerminalAdapter {
    async charge(amount) {
        return { approved: true, transactionRef: `ch_stripe_${Date.now()}`, method: 'CARD', amountCharged: amount };
    }
}
exports.StripeTerminalAdapter = StripeTerminalAdapter;
class CashDrawerAdapter {
    async charge(amount) {
        return { approved: true, transactionRef: `cash_${Date.now()}`, method: 'CASH', amountCharged: amount };
    }
}
exports.CashDrawerAdapter = CashDrawerAdapter;
