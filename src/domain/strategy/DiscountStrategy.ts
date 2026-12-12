import { Order } from '../types';

export interface IDiscountStrategy {
  apply(order: Order): number;
}

export class BogoStrategy implements IDiscountStrategy {
  apply(order: Order): number {
    const allPrices = order.items.flatMap((i) => Array(i.qty).fill(i.unitPrice)).sort((a, b) => a - b);
    const freeCount = Math.floor(allPrices.length / 3);
    return allPrices.slice(0, freeCount).reduce((sum, p) => sum + p, 0);
  }
}

export class VIPTierStrategy implements IDiscountStrategy {
  apply(order: Order): number {
    if (order.customerTier === 'VIP') return Number((order.subtotal * 0.15).toFixed(2));
    if (order.customerTier === 'EMPLOYEE') return Number((order.subtotal * 0.25).toFixed(2));
    return 0;
  }
}

export class FlashSaleStrategy implements IDiscountStrategy {
  constructor(private percentOff: number) {}
  apply(order: Order): number {
    return Number((order.subtotal * (this.percentOff / 100)).toFixed(2));
  }
}

export class PricingContext {
  constructor(private strategy: IDiscountStrategy) {}
  setStrategy(strategy: IDiscountStrategy) { this.strategy = strategy; }
  calculateDiscount(order: Order): number { return this.strategy.apply(order); }
}
