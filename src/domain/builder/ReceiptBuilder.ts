import { Order } from '../types';

export class ReceiptBuilder {
  private lines: string[] = [];

  addHeader(tenantName: string, branchName: string): this {
    this.lines.push(`=== ${tenantName} (${branchName}) ===`);
    return this;
  }
  addLineItems(order: Order): this {
    order.items.forEach((i) => this.lines.push(`${i.qty}x ${i.getDescription()} - $${i.getPrice().toFixed(2)}`));
    return this;
  }
  addTotals(order: Order): this {
    this.lines.push(`Subtotal: $${order.subtotal.toFixed(2)} | Discount: -$${order.discountTotal.toFixed(2)}`);
    this.lines.push(`Tax: $${order.taxTotal.toFixed(2)} | TOTAL: $${order.grandTotal.toFixed(2)}`);
    return this;
  }
  addFooter(orderId: string): this {
    this.lines.push(`Return Barcode: *${orderId}*`);
    return this;
  }
  build(): string {
    return this.lines.join('\n');
  }
}
