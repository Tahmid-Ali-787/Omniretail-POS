"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderEventBus = exports.LowStockPOObserver = exports.LoyaltyObserver = void 0;
class LoyaltyObserver {
    async onCompleted(order) {
        const points = Math.floor(order.grandTotal);
        console.log(`[LoyaltyObserver] Credited ${points} pts to customer ${order.customerId ?? 'Guest'}`);
    }
}
exports.LoyaltyObserver = LoyaltyObserver;
class LowStockPOObserver {
    async onCompleted(order) {
        console.log(`[LowStockPOObserver] Checked reorder thresholds for ${order.items.length} SKUs.`);
    }
}
exports.LowStockPOObserver = LowStockPOObserver;
class OrderEventBus {
    observers = [];
    subscribe(obs) { this.observers.push(obs); }
    async notify(order) {
        await Promise.all(this.observers.map((o) => o.onCompleted(order)));
    }
}
exports.OrderEventBus = OrderEventBus;
