import { PoolClient } from 'pg';
import { IBarcodeRepository, BarcodeStats } from '../../domain/repositories/IBarcodeRepository';

export class PostgresBarcodeRepository implements IBarcodeRepository {
  constructor(private client: PoolClient) {}

  async getNextNumber(tenantId: string): Promise<number> {
    // Atomic increment — safe under concurrent requests
    const res = await this.client.query(
      `UPDATE barcode_sequences
       SET last_number = last_number + 1
       WHERE tenant_id = $1
       RETURNING last_number`,
      [tenantId]
    );
    if (res.rows.length === 0) {
      // Create sequence row if missing (first-time tenant)
      const ins = await this.client.query(
        `INSERT INTO barcode_sequences (tenant_id, last_number)
         VALUES ($1, 1)
         ON CONFLICT (tenant_id) DO UPDATE SET last_number = barcode_sequences.last_number + 1
         RETURNING last_number`,
        [tenantId]
      );
      return Number(ins.rows[0].last_number);
    }
    return Number(res.rows[0].last_number);
  }

  async findByBarcode(barcode: string): Promise<{ productId: string; name: string; sku: string } | null> {
    const res = await this.client.query(
      `SELECT id AS product_id, name, sku FROM products WHERE barcode = $1 LIMIT 1`,
      [barcode]
    );
    if (res.rows.length === 0) return null;
    return { productId: res.rows[0].product_id, name: res.rows[0].name, sku: res.rows[0].sku };
  }

  async getBarcodeStats(): Promise<BarcodeStats> {
    const res = await this.client.query(
      `SELECT
         COUNT(*)::int AS total_products,
         COUNT(CASE WHEN barcode IS NOT NULL AND barcode != '' THEN 1 END)::int AS with_barcode,
         COUNT(CASE WHEN barcode IS NULL OR barcode = '' THEN 1 END)::int AS without_barcode,
         COUNT(CASE WHEN barcode_source = 'INTERNAL' THEN 1 END)::int AS internal_barcodes,
         COUNT(CASE WHEN barcode_source = 'MANUFACTURER' THEN 1 END)::int AS manufacturer_barcodes,
         COUNT(CASE WHEN barcode_source = 'MANUAL' THEN 1 END)::int AS manual_barcodes
       FROM products`
    );
    const r = res.rows[0];
    return {
      totalProducts: r.total_products,
      withBarcode: r.with_barcode,
      withoutBarcode: r.without_barcode,
      internalBarcodes: r.internal_barcodes,
      manufacturerBarcodes: r.manufacturer_barcodes,
      manualBarcodes: r.manual_barcodes,
    };
  }
}
