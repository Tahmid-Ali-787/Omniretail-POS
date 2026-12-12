import { LineItem } from '../types';

export abstract class BaseItemDecorator implements LineItem {
  constructor(protected wrapped: LineItem) {}
  get productId() { return this.wrapped.productId; }
  get sku() { return this.wrapped.sku; }
  get name() { return this.wrapped.name; }
  get unitPrice() { return this.wrapped.unitPrice; }
  get qty() { return this.wrapped.qty; }
  get serialNumber() { return this.wrapped.serialNumber; }
  getPrice(): number { return this.wrapped.getPrice(); }
  getDescription(): string { return this.wrapped.getDescription(); }
}

export class ExtendedWarrantyDecorator extends BaseItemDecorator {
  constructor(item: LineItem, private warrantyCost = 29.99) {
    super(item);
  }
  getPrice(): number { return this.wrapped.getPrice() + this.warrantyCost; }
  getDescription(): string { return `${this.wrapped.getDescription()} + 1-Yr Extended Warranty ($${this.warrantyCost})`; }
}

export class GiftWrapDecorator extends BaseItemDecorator {
  constructor(item: LineItem, private wrapFee = 4.99) {
    super(item);
  }
  getPrice(): number { return this.wrapped.getPrice() + this.wrapFee; }
  getDescription(): string { return `${this.wrapped.getDescription()} + Gift Wrap ($${this.wrapFee})`; }
}
