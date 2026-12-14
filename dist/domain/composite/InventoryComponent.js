"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CompositeBundle = exports.LeafProduct = void 0;
class LeafProduct {
    sku;
    price;
    qtyOnHand;
    constructor(sku, price, qtyOnHand) {
        this.sku = sku;
        this.price = price;
        this.qtyOnHand = qtyOnHand;
    }
    getPrice() {
        return this.price;
    }
    deductStock(qty) {
        if (this.qtyOnHand < qty)
            throw new Error(`Insufficient stock for SKU: ${this.sku}`);
        this.qtyOnHand -= qty;
        return [`Deducted ${qty}x ${this.sku} (Remaining: ${this.qtyOnHand})`];
    }
}
exports.LeafProduct = LeafProduct;
class CompositeBundle {
    sku;
    bundleDiscount;
    children = [];
    constructor(sku, bundleDiscount = 0) {
        this.sku = sku;
        this.bundleDiscount = bundleDiscount;
    }
    add(component, qtyPerBundle = 1) {
        this.children.push({ component, qtyPerBundle });
    }
    getPrice() {
        const total = this.children.reduce((sum, c) => sum + c.component.getPrice() * c.qtyPerBundle, 0);
        return Number((total - this.bundleDiscount).toFixed(2));
    }
    deductStock(qty) {
        return this.children.flatMap((c) => c.component.deductStock(c.qtyPerBundle * qty));
    }
}
exports.CompositeBundle = CompositeBundle;
