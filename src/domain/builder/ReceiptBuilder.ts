import { Order } from '../types';

export class ReceiptBuilder {
  private lines: string[] = [];

  constructor(private currency = '$') {}

  addHeader(tenantName: string, branchName: string): this {
    this.lines.push(`=== ${tenantName} (${branchName}) ===`);
    return this;
  }
  addLineItems(order: Order): this {
    order.items.forEach((i) =>
      this.lines.push(`${i.qty}x ${i.getDescription()} - ${this.currency}${i.getPrice().toFixed(2)}`)
    );
    return this;
  }
  addTotals(order: Order): this {
    this.lines.push(`Subtotal: ${this.currency}${order.subtotal.toFixed(2)} | Discount: -${this.currency}${order.discountTotal.toFixed(2)}`);
    this.lines.push(`Tax: ${this.currency}${order.taxTotal.toFixed(2)} | TOTAL: ${this.currency}${order.grandTotal.toFixed(2)}`);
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
