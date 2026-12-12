export interface IBarcodeRepository {
  getNextNumber(tenantId: string): Promise<number>;
  findByBarcode(barcode: string): Promise<{ productId: string; name: string; sku: string } | null>;
  getBarcodeStats(): Promise<BarcodeStats>;
}

export interface BarcodeStats {
  totalProducts: number;
  withBarcode: number;
  withoutBarcode: number;
  internalBarcodes: number;
  manufacturerBarcodes: number;
  manualBarcodes: number;
}
