export interface IInventoryComponent {
  sku: string;
  getPrice(): number;
  deductStock(qty: number): string[];
}

export class LeafProduct implements IInventoryComponent {
  constructor(public sku: string, private price: number, public qtyOnHand: number) {}

  getPrice(): number {
    return this.price;
  }

  deductStock(qty: number): string[] {
    if (this.qtyOnHand < qty) throw new Error(`Insufficient stock for SKU: ${this.sku}`);
    this.qtyOnHand -= qty;
    return [`Deducted ${qty}x ${this.sku} (Remaining: ${this.qtyOnHand})`];
  }
}

export class CompositeBundle implements IInventoryComponent {
  private children: { component: IInventoryComponent; qtyPerBundle: number }[] = [];

  constructor(public sku: string, private bundleDiscount = 0) {}

  add(component: IInventoryComponent, qtyPerBundle = 1): void {
    this.children.push({ component, qtyPerBundle });
  }

  getPrice(): number {
    const total = this.children.reduce((sum, c) => sum + c.component.getPrice() * c.qtyPerBundle, 0);
    return Number((total - this.bundleDiscount).toFixed(2));
  }

  deductStock(qty: number): string[] {
    return this.children.flatMap((c) => c.component.deductStock(c.qtyPerBundle * qty));
  }
}
