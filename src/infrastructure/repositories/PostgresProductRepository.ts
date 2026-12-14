import { PoolClient } from 'pg';
import {
  IProductRepository, ProductRecord, BarcodeFilters, CreateProductData,
  UpdateProductData, BranchStockInfo,
} from '../../domain/repositories/IProductRepository';

/**
 * Every query is explicitly scoped by tenant_id. RLS is enabled in PostgreSQL
 * as a second layer, but the application never relies on it alone.
 */
export class PostgresProductRepository implements IProductRepository {
  constructor(private client: PoolClient, private tenantId: string) {}

  async getBranches(): Promise<{ id: string; name: string }[]> {
    const res = await this.client.query(
      `SELECT id, name FROM branches WHERE tenant_id=$1 AND is_active=TRUE ORDER BY name ASC`,
      [this.tenantId]
    );
    return res.rows.map((r) => ({ id: r.id, name: r.name }));
  }

  async getProductBranchStock(productId: string): Promise<BranchStockInfo[]> {
    const res = await this.client.query(
      `SELECT b.id AS branch_id, b.name AS branch_name,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand,
              COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM branches b
       LEFT JOIN inventory_levels il
         ON il.branch_id=b.id AND il.product_id=$2 AND il.tenant_id=$1
       WHERE b.tenant_id=$1 AND b.is_active=TRUE
       ORDER BY b.name ASC`,
      [this.tenantId, productId]
    );
    return res.rows.map((r) => ({
      branchId: r.branch_id,
      branchName: r.branch_name,
      qtyOnHand: Number(r.qty_on_hand),
      reorderThreshold: Number(r.reorder_threshold),
    }));
  }

  async findByBranch(branchId: string): Promise<ProductRecord[]> {
    const branch = await this.client.query(
      'SELECT id FROM branches WHERE id=$1 AND tenant_id=$2',
      [branchId, this.tenantId]
    );
    if (branch.rows.length === 0) return [];
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand,
              COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il
         ON il.product_id=p.id AND il.branch_id=$2 AND il.tenant_id=$1
       WHERE p.tenant_id=$1 AND p.is_active=TRUE
       ORDER BY p.name ASC`,
      [this.tenantId, branchId]
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async findById(productId: string): Promise<ProductRecord | null> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              0 AS qty_on_hand, 5 AS reorder_threshold
       FROM products p
       WHERE p.id=$1 AND p.tenant_id=$2 AND p.is_active=TRUE
       LIMIT 1`,
      [productId, this.tenantId]
    );
    if (res.rows.length === 0) return null;
    const prod = this.mapRow(res.rows[0]);
    prod.branchStock = await this.getProductBranchStock(prod.id);
    return prod;
  }

  async getStockForUpdate(branchId: string, productId: string): Promise<{ qtyOnHand: number; reorderThreshold: number } | null> {
    const res = await this.client.query(
      `SELECT il.qty_on_hand, il.reorder_threshold
       FROM inventory_levels il
       JOIN branches b ON b.id=il.branch_id AND b.tenant_id=il.tenant_id
       WHERE il.tenant_id=$1 AND il.branch_id=$2 AND il.product_id=$3
       FOR UPDATE OF il`,
      [this.tenantId, branchId, productId]
    );
    if (!res.rows[0]) return null;
    return {
      qtyOnHand: Number(res.rows[0].qty_on_hand),
      reorderThreshold: Number(res.rows[0].reorder_threshold),
    };
  }

  async findBySku(sku: string, branchId: string): Promise<ProductRecord | null> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand,
              COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il
         ON il.product_id=p.id AND il.branch_id=$2 AND il.tenant_id=$1
       WHERE p.tenant_id=$1 AND p.is_active=TRUE AND (p.sku=$3 OR p.barcode=$3)
       LIMIT 1`,
      [this.tenantId, branchId, sku]
    );
    if (res.rows.length === 0) return null;
    const prod = this.mapRow(res.rows[0]);
    prod.branchStock = await this.getProductBranchStock(prod.id);
    return prod;
  }

  async findByBarcode(barcode: string, branchId: string): Promise<ProductRecord | null> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand,
              COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il
         ON il.product_id=p.id AND il.branch_id=$2 AND il.tenant_id=$1
       WHERE p.tenant_id=$1 AND p.is_active=TRUE AND p.barcode=$3
       LIMIT 1`,
      [this.tenantId, branchId, barcode]
    );
    if (res.rows.length === 0) return null;
    const prod = this.mapRow(res.rows[0]);
    prod.branchStock = await this.getProductBranchStock(prod.id);
    return prod;
  }

  async restockProduct(branchId: string, productId: string, qty: number): Promise<{ newQty: number }> {
    await this.assertBranch(branchId);
    await this.assertProduct(productId);
    const res = await this.client.query(
      `INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
       VALUES ($1,$2,$3,$4,5)
       ON CONFLICT (product_id, branch_id)
       DO UPDATE SET qty_on_hand=inventory_levels.qty_on_hand + EXCLUDED.qty_on_hand, updated_at=NOW()
       RETURNING qty_on_hand`,
      [this.tenantId, productId, branchId, qty]
    );
    return { newQty: Number(res.rows[0].qty_on_hand) };
  }

  async deductStock(branchId: string, productIdOrSku: string, qty: number): Promise<{ remainingQty: number; belowThreshold: boolean }> {
    let pid = productIdOrSku;
    if (!/^[0-9a-f-]{36}$/i.test(productIdOrSku)) {
      const pRes = await this.client.query(
        'SELECT id FROM products WHERE sku=$1 AND tenant_id=$2 LIMIT 1',
        [productIdOrSku, this.tenantId]
      );
      if (pRes.rows[0]) pid = pRes.rows[0].id;
    }
    const lockRes = await this.client.query(
      `SELECT il.id, il.qty_on_hand, il.reorder_threshold
       FROM inventory_levels il
       JOIN branches b ON b.id=il.branch_id AND b.tenant_id=il.tenant_id
       WHERE il.branch_id=$1 AND il.product_id=$2 AND il.tenant_id=$3
       FOR UPDATE`,
      [branchId, pid, this.tenantId]
    );
    if (lockRes.rows.length === 0) throw new Error('Inventory record not found for this product at this branch.');
    const row = lockRes.rows[0];
    if (Number(row.qty_on_hand) < qty) {
      throw new Error(`Insufficient stock (on hand: ${row.qty_on_hand}, requested: ${qty}).`);
    }
    const newQty = Number(row.qty_on_hand) - qty;
    await this.client.query(
      'UPDATE inventory_levels SET qty_on_hand=$1, updated_at=NOW() WHERE id=$2 AND tenant_id=$3',
      [newQty, row.id, this.tenantId]
    );
    return { remainingQty: newQty, belowThreshold: newQty <= Number(row.reorder_threshold) };
  }

  async restoreStock(branchId: string, productId: string, qty: number): Promise<void> {
    await this.client.query(
      `INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
       VALUES ($1,$2,$3,$4,5)
       ON CONFLICT (product_id, branch_id)
       DO UPDATE SET qty_on_hand=inventory_levels.qty_on_hand + EXCLUDED.qty_on_hand, updated_at=NOW()`,
      [this.tenantId, productId, branchId, qty]
    );
  }

  async markSerialSold(serialImei: string, warrantyMonths = 12, productId?: string, branchId?: string): Promise<string> {
    const res = await this.client.query(
      `UPDATE product_serials
       SET status='SOLD', warranty_expiry=(CURRENT_DATE + ($3 || ' months')::INTERVAL)::DATE
       WHERE serial_imei=$1 AND tenant_id=$2 AND status='IN_STOCK'
       RETURNING id`,
      [serialImei, this.tenantId, warrantyMonths]
    );
    if (res.rows[0]) return res.rows[0].id;
    if (!productId || !branchId) throw new Error(`Serial ${serialImei} is not available in stock.`);
    await this.assertProduct(productId);
    const ins = await this.client.query(
      `INSERT INTO product_serials (tenant_id, product_id, branch_id, serial_imei, status, warranty_expiry)
       VALUES ($1,$2,$3,$4,'SOLD',(CURRENT_DATE + ($5 || ' months')::INTERVAL)::DATE)
       ON CONFLICT (serial_imei) DO UPDATE
       SET status='SOLD', warranty_expiry=(CURRENT_DATE + ($5 || ' months')::INTERVAL)::DATE
       WHERE product_serials.tenant_id=$1
       RETURNING id`,
      [this.tenantId, productId, branchId, serialImei, warrantyMonths]
    );
    if (!ins.rows[0]) throw new Error('Serial number belongs to another shop.');
    return ins.rows[0].id;
  }

  async assignBarcode(productId: string, barcode: string, source: string): Promise<void> {
    await this.client.query(
      `UPDATE products SET barcode=$1, barcode_source=$2, barcode_assigned_at=NOW(), updated_at=NOW()
       WHERE id=$3 AND tenant_id=$4`,
      [barcode, source, productId, this.tenantId]
    );
  }

  async findProductsWithoutBarcodes(): Promise<ProductRecord[]> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              0 AS qty_on_hand, 5 AS reorder_threshold
       FROM products p
       WHERE p.tenant_id=$1 AND p.is_active=TRUE AND (p.barcode IS NULL OR p.barcode='')
       ORDER BY p.created_at ASC`,
      [this.tenantId]
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async findAllWithBarcodeInfo(filters?: BarcodeFilters): Promise<ProductRecord[]> {
    const conditions = ['p.tenant_id=$1', 'p.is_active=TRUE'];
    const params: any[] = [this.tenantId];
    let paramIdx = 2;
    const branchId = filters?.branchId;
    if (!branchId) throw new Error('branchId is required.');

    if (filters?.search) {
      conditions.push(`(LOWER(p.name) LIKE $${paramIdx} OR LOWER(p.sku) LIKE $${paramIdx} OR LOWER(COALESCE(p.barcode,'')) LIKE $${paramIdx})`);
      params.push(`%${filters.search.toLowerCase()}%`);
      paramIdx++;
    }
    if (filters?.source && filters.source !== 'ALL') {
      if (filters.source === 'HAS') conditions.push(`(p.barcode IS NOT NULL AND p.barcode<>'')`);
      else if (filters.source === 'NONE') conditions.push(`(p.barcode IS NULL OR p.barcode='')`);
      else { conditions.push(`p.barcode_source=$${paramIdx}`); params.push(filters.source); paramIdx++; }
    }
    if (filters?.category && filters.category !== 'All') {
      conditions.push(`p.category=$${paramIdx}`); params.push(filters.category); paramIdx++;
    }
    if (filters?.stockStatus && filters.stockStatus !== 'ALL') {
      if (filters.stockStatus === 'IN_STOCK') conditions.push(`COALESCE(il.qty_on_hand,0)>0`);
      else if (filters.stockStatus === 'LOW_STOCK') conditions.push(`COALESCE(il.qty_on_hand,0)>0 AND COALESCE(il.qty_on_hand,0)<=COALESCE(il.reorder_threshold,5)`);
      else if (filters.stockStatus === 'OUT_OF_STOCK') conditions.push(`COALESCE(il.qty_on_hand,0)<=0`);
    }

    const limit = Math.min(Number(filters?.limit) || 100, 200);
    const offset = ((Number(filters?.page) || 1) - 1) * limit;
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location, p.image_url,
              COALESCE(il.qty_on_hand,0) AS qty_on_hand,
              COALESCE(il.reorder_threshold,5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il
         ON il.product_id=p.id AND il.branch_id=$${paramIdx} AND il.tenant_id=p.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.name ASC
       LIMIT $${paramIdx + 1} OFFSET $${paramIdx + 2}`,
      [...params, branchId, limit, offset]
    );
    const products = res.rows.map((r) => this.mapRow(r));
    for (const p of products) p.branchStock = await this.getProductBranchStock(p.id);
    return products;
  }

  async createProduct(data: CreateProductData): Promise<ProductRecord> {
    if (data.tenantId !== this.tenantId) throw new Error('Tenant mismatch.');
    const res = await this.client.query(
      `INSERT INTO products
         (tenant_id, sku, barcode, barcode_source, barcode_assigned_at, name, product_type,
          base_price, cost_price, category, icon_emoji)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id, sku, barcode, barcode_source, barcode_assigned_at, name, product_type,
                 base_price, cost_price, category, icon_emoji, aisle_bin_location, image_url`,
      [data.tenantId, data.sku, data.barcode || null,
       data.barcodeSource || (data.barcode ? 'MANUAL' : 'NONE'),
       data.barcode ? new Date() : null, data.name, data.productType,
       data.basePrice, data.costPrice, data.category, data.iconEmoji || '📦']
    );
    return this.mapRow({ ...res.rows[0], qty_on_hand: 0, reorder_threshold: 5 });
  }

  async updateProduct(productId: string, data: UpdateProductData): Promise<ProductRecord> {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;
    const set = (column: string, value: any) => { fields.push(`${column}=$${idx++}`); values.push(value); };
    if (data.name !== undefined) set('name', data.name);
    if (data.sku !== undefined) set('sku', data.sku);
    if (data.barcode !== undefined) { set('barcode', data.barcode || null); fields.push('barcode_assigned_at=NOW()'); }
    if (data.barcodeSource !== undefined) set('barcode_source', data.barcodeSource);
    if (data.productType !== undefined) set('product_type', data.productType);
    if (data.basePrice !== undefined) set('base_price', data.basePrice);
    if (data.costPrice !== undefined) set('cost_price', data.costPrice);
    if (data.category !== undefined) set('category', data.category);
    if (data.iconEmoji !== undefined) set('icon_emoji', data.iconEmoji);
    if (data.aisleBinLocation !== undefined) set('aisle_bin_location', data.aisleBinLocation);
    if ((data as any).isActive !== undefined) set('is_active', !!(data as any).isActive);
    if ((data as any).imageUrl !== undefined) set('image_url', (data as any).imageUrl || null);
    fields.push('updated_at=NOW()');

    values.push(productId, this.tenantId);
    const res = await this.client.query(
      `UPDATE products SET ${fields.join(', ')} WHERE id=$${idx++} AND tenant_id=$${idx} RETURNING *`,
      values
    );
    if (res.rows.length === 0) throw new Error('Product not found.');
    return this.mapRow({ ...res.rows[0], qty_on_hand: res.rows[0].qty_on_hand ?? 0 });
  }

  async archiveProduct(productId: string): Promise<void> {
    const res = await this.client.query(
      `UPDATE products SET is_active=FALSE, deleted_at=NOW(), updated_at=NOW()
       WHERE id=$1 AND tenant_id=$2`,
      [productId, this.tenantId]
    );
    if (res.rowCount === 0) throw new Error('Product not found.');
  }

  async createInventoryLevel(branchId: string, productId: string, qty: number): Promise<void> {
    await this.assertBranch(branchId);
    await this.assertProduct(productId);
    await this.client.query(
      `INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
       VALUES ($1,$2,$3,$4,5)
       ON CONFLICT (product_id, branch_id)
       DO UPDATE SET qty_on_hand=inventory_levels.qty_on_hand + EXCLUDED.qty_on_hand, updated_at=NOW()`,
      [this.tenantId, productId, branchId, qty]
    );
  }

  private async assertBranch(branchId: string): Promise<void> {
    const r = await this.client.query('SELECT id FROM branches WHERE id=$1 AND tenant_id=$2', [branchId, this.tenantId]);
    if (!r.rows[0]) throw new Error('Branch not found in this shop.');
  }

  private async assertProduct(productId: string): Promise<void> {
    const r = await this.client.query('SELECT id FROM products WHERE id=$1 AND tenant_id=$2', [productId, this.tenantId]);
    if (!r.rows[0]) throw new Error('Product not found in this shop.');
  }

  private mapRow(r: any): ProductRecord {
    return {
      id: r.id,
      sku: r.sku,
      barcode: r.barcode,
      barcodeSource: r.barcode_source,
      barcodeAssignedAt: r.barcode_assigned_at,
      name: r.name,
      productType: r.product_type,
      basePrice: Number(r.base_price),
      costPrice: Number(r.cost_price),
      category: r.category,
      iconEmoji: r.icon_emoji,
      aisleBinLocation: r.aisle_bin_location,
      qtyOnHand: Number(r.qty_on_hand ?? 0),
      reorderThreshold: Number(r.reorder_threshold ?? 5),
      branchStock: undefined,
    };
  }
}
