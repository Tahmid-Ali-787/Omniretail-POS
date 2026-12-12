import { Order } from '../domain/types';
import { PricingContext, VIPTierStrategy } from '../domain/strategy/DiscountStrategy';
import { CashDrawerAdapter, StripeTerminalAdapter } from '../domain/adapter/PaymentAdapter';
import { OrderEventBus } from '../domain/observer/OrderEventBus';
import { ReceiptBuilder } from '../domain/builder/ReceiptBuilder';
import { DraftState } from '../domain/state/OrderState';
import { UnitOfWork } from '../infrastructure/db/UnitOfWork';

export class CheckoutFacade {
  constructor(private eventBus: OrderEventBus) {}

  async processCheckout(order: Order, method: 'CARD' | 'CASH', persistToDb = true) {
    // 1. Pricing Strategy
    order.subtotal = order.items.reduce((sum, i) => sum + i.getPrice() * i.qty, 0);
    const pricing = new PricingContext(new VIPTierStrategy());
    order.discountTotal = pricing.calculateDiscount(order);
    order.taxTotal = Number(((order.subtotal - order.discountTotal) * 0.08).toFixed(2));
    order.grandTotal = Number((order.subtotal - order.discountTotal + order.taxTotal).toFixed(2));

    // 2. Payment Adapter
    const gateway = method === 'CARD' ? new StripeTerminalAdapter() : new CashDrawerAdapter();
    const payment = await gateway.charge(order.grandTotal);
    if (!payment.approved) throw new Error('Payment declined.');

    // 3. State Transition
    new DraftState().complete(order);

    // 4. Receipt Builder (build before DB so we can persist it)
    const receipt = new ReceiptBuilder()
      .addHeader('OmniRetail Tenant', order.branchId)
      .addLineItems(order)
      .addTotals(order)
      .addFooter(order.id)
      .build();

    // 5. ACID Persistence via Unit of Work (RLS-scoped)
    if (persistToDb) {
      await UnitOfWork.execute(order.tenantId, async (uow) => {
        for (const item of order.items) {
          const stock = await uow.products.deductStock(order.branchId, item.productId, item.qty);
          if (stock.belowThreshold) {
            console.log(`[Auto-PO Trigger] Product ${item.sku} dropped to ${stock.remainingQty} units.`);
          }
          if (item.serialNumber) {
            await uow.products.markSerialSold(item.serialNumber, 12, item.productId, order.branchId);
          }
        }
        // Save order with receipt text so it can be retrieved later
        (order as any).paymentMethod = method;
        order.id = await uow.orders.save(order, receipt);
      });
    }

    // 6. Async Observers
    await this.eventBus.notify(order);

    return { order, payment, receipt };
  }
}
