"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReceiptBuilder = void 0;
class ReceiptBuilder {
    currency;
    lines = [];
    constructor(currency = '$') {
        this.currency = currency;
    }
    addHeader(tenantName, branchName) {
        this.lines.push(`=== ${tenantName} (${branchName}) ===`);
        return this;
    }
    addLineItems(order) {
        order.items.forEach((i) => this.lines.push(`${i.qty}x ${i.getDescription()} - ${this.currency}${i.getPrice().toFixed(2)}`));
        return this;
    }
    addTotals(order) {
        this.lines.push(`Subtotal: ${this.currency}${order.subtotal.toFixed(2)} | Discount: -${this.currency}${order.discountTotal.toFixed(2)}`);
        this.lines.push(`Tax: ${this.currency}${order.taxTotal.toFixed(2)} | TOTAL: ${this.currency}${order.grandTotal.toFixed(2)}`);
        return this;
    }
    addFooter(orderId) {
        this.lines.push(`Return Barcode: *${orderId}*`);
        return this;
    }
    build() {
        return this.lines.join('\n');
    }
}
exports.ReceiptBuilder = ReceiptBuilder;
