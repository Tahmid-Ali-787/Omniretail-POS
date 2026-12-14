"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GiftWrapDecorator = exports.ExtendedWarrantyDecorator = exports.BaseItemDecorator = void 0;
class BaseItemDecorator {
    wrapped;
    constructor(wrapped) {
        this.wrapped = wrapped;
    }
    get productId() { return this.wrapped.productId; }
    get sku() { return this.wrapped.sku; }
    get name() { return this.wrapped.name; }
    get unitPrice() { return this.wrapped.unitPrice; }
    get qty() { return this.wrapped.qty; }
    get serialNumber() { return this.wrapped.serialNumber; }
    getPrice() { return this.wrapped.getPrice(); }
    getDescription() { return this.wrapped.getDescription(); }
}
exports.BaseItemDecorator = BaseItemDecorator;
class ExtendedWarrantyDecorator extends BaseItemDecorator {
    warrantyCost;
    constructor(item, warrantyCost = 29.99) {
        super(item);
        this.warrantyCost = warrantyCost;
    }
    getPrice() { return this.wrapped.getPrice() + this.warrantyCost; }
    getDescription() { return `${this.wrapped.getDescription()} + 1-Yr Extended Warranty ($${this.warrantyCost})`; }
}
exports.ExtendedWarrantyDecorator = ExtendedWarrantyDecorator;
class GiftWrapDecorator extends BaseItemDecorator {
    wrapFee;
    constructor(item, wrapFee = 4.99) {
        super(item);
        this.wrapFee = wrapFee;
    }
    getPrice() { return this.wrapped.getPrice() + this.wrapFee; }
    getDescription() { return `${this.wrapped.getDescription()} + Gift Wrap ($${this.wrapFee})`; }
}
exports.GiftWrapDecorator = GiftWrapDecorator;
