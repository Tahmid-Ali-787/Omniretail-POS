export type ProductType = 'STANDARD' | 'MATRIX' | 'SERIALIZED' | 'BUNDLE' | 'TRADE_IN';
export type OrderStatus = 'DRAFT' | 'PARKED' | 'PARTIALLY_PAID' | 'COMPLETED' | 'RETURNED';
export type CustomerTier = 'STANDARD' | 'VIP' | 'EMPLOYEE' | 'WHOLESALE';

export interface LineItem {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  qty: number;
  serialNumber?: string;
  decorators?: string[];
  getPrice(): number;
  getDescription(): string;
}

export interface Order {
  id: string;
  tenantId: string;
  branchId: string;
  cashierId: string;
  customerId?: string;
  customerTier: CustomerTier;
  items: LineItem[];
  stateName: OrderStatus;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  createdAt: Date;
}
