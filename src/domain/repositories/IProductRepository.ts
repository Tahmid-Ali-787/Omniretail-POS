import { ProductType } from '../types';

export interface BranchStockInfo {
  branchId: string;
  branchName: string;
  qtyOnHand: number;
  reorderThreshold: number;
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode?: string;
  barcodeSource?: string;
  barcodeAssignedAt?: Date;
  name: string;
  productType: ProductType;
  basePrice: number;
  costPrice: number;
  category: string;
  iconEmoji?: string;
  aisleBinLocation?: string;
  qtyOnHand: number;
  reorderThreshold: number;
  branchStock?: BranchStockInfo[];
}

export interface IProductRepository {
  getBranches(): Promise<{ id: string; name: string }[]>;
  findByBranch(branchId: string): Promise<ProductRecord[]>;
  findById(productId: string): Promise<ProductRecord | null>;
  findBySku(sku: string, branchId: string): Promise<ProductRecord | null>;
  findByBarcode(barcode: string, branchId: string): Promise<ProductRecord | null>;
  getProductBranchStock(productId: string): Promise<BranchStockInfo[]>;
  deductStock(branchId: string, productIdOrSku: string, qty: number): Promise<{ remainingQty: number; belowThreshold: boolean }>;
  getStockForUpdate(branchId: string, productId: string): Promise<{ qtyOnHand: number; reorderThreshold: number } | null>;
  markSerialSold(serialImei: string, warrantyMonths?: number, productId?: string, branchId?: string): Promise<string>;
  restockProduct(branchId: string, productId: string, qty: number): Promise<{ newQty: number }>;
  assignBarcode(productId: string, barcode: string, source: string): Promise<void>;
  findProductsWithoutBarcodes(): Promise<ProductRecord[]>;
  findAllWithBarcodeInfo(filters?: BarcodeFilters): Promise<ProductRecord[]>;
  createProduct(data: CreateProductData): Promise<ProductRecord>;
  createInventoryLevel(branchId: string, productId: string, qty: number): Promise<void>;
  updateProduct(productId: string, data: UpdateProductData): Promise<ProductRecord>;
  archiveProduct(productId: string): Promise<void>;
}

export interface BarcodeFilters {
  search?: string;
  source?: string;    // 'ALL' | 'INTERNAL' | 'MANUFACTURER' | 'MANUAL' | 'NONE'
  category?: string;
  branchId?: string;
  stockStatus?: string; // 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'
  page?: number;
  limit?: number;
}

export interface CreateProductData {
  tenantId: string;
  sku: string;
  barcode?: string;
  barcodeSource?: string;
  name: string;
  productType: ProductType;
  basePrice: number;
  costPrice: number;
  category: string;
  iconEmoji?: string;
}

export interface UpdateProductData {
  name?: string;
  sku?: string;
  barcode?: string;
  barcodeSource?: string;
  productType?: ProductType;
  basePrice?: number;
  costPrice?: number;
  category?: string;
  iconEmoji?: string;
  aisleBinLocation?: string;
}
