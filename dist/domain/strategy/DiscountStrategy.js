"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PricingContext = exports.FlashSaleStrategy = exports.VIPTierStrategy = exports.BogoStrategy = void 0;
class BogoStrategy {
    apply(order) {
        const allPrices = order.items.flatMap((i) => Array(i.qty).fill(i.unitPrice)).sort((a, b) => a - b);
        const freeCount = Math.floor(allPrices.length / 3);
        return allPrices.slice(0, freeCount).reduce((sum, p) => sum + p, 0);
    }
}
exports.BogoStrategy = BogoStrategy;
class VIPTierStrategy {
    apply(order) {
        if (order.customerTier === 'VIP')
            return Number((order.subtotal * 0.15).toFixed(2));
        if (order.customerTier === 'EMPLOYEE')
            return Number((order.subtotal * 0.25).toFixed(2));
        return 0;
    }
}
exports.VIPTierStrategy = VIPTierStrategy;
class FlashSaleStrategy {
    percentOff;
    constructor(percentOff) {
        this.percentOff = percentOff;
    }
    apply(order) {
        return Number((order.subtotal * (this.percentOff / 100)).toFixed(2));
    }
}
exports.FlashSaleStrategy = FlashSaleStrategy;
class PricingContext {
    strategy;
    constructor(strategy) {
        this.strategy = strategy;
    }
    setStrategy(strategy) { this.strategy = strategy; }
    calculateDiscount(order) { return this.strategy.apply(order); }
}
exports.PricingContext = PricingContext;
