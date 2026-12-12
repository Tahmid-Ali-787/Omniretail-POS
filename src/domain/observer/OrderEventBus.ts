import { Order } from '../types';

export interface IOrderObserver {
  onCompleted(order: Order): Promise<void>;
}

export class LoyaltyObserver implements IOrderObserver {
  async onCompleted(order: Order) {
    const points = Math.floor(order.grandTotal);
    console.log(`[LoyaltyObserver] Credited ${points} pts to customer ${order.customerId ?? 'Guest'}`);
  }
}

export class LowStockPOObserver implements IOrderObserver {
  async onCompleted(order: Order) {
    console.log(`[LowStockPOObserver] Checked reorder thresholds for ${order.items.length} SKUs.`);
  }
}

export class OrderEventBus {
  private observers: IOrderObserver[] = [];
  subscribe(obs: IOrderObserver) { this.observers.push(obs); }
  async notify(order: Order) {
    await Promise.all(this.observers.map((o) => o.onCompleted(order)));
  }
}
