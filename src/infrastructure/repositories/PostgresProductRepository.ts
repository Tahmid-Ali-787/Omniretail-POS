import { PoolClient } from 'pg';
import { IProductRepository, ProductRecord, BarcodeFilters, CreateProductData, UpdateProductData, BranchStockInfo } from '../../domain/repositories/IProductRepository';

export class PostgresProductRepository implements IProductRepository {
  constructor(private client: PoolClient) {}

  async getBranches(): Promise<{ id: string; name: string }[]> {
    const res = await this.client.query(
      `SELECT id, name FROM branches ORDER BY name ASC`
    );
    return res.rows.map(r => ({ id: r.id, name: r.name }));
  }

  async getProductBranchStock(productId: string): Promise<BranchStockInfo[]> {
    const res = await this.client.query(
      `SELECT b.id AS branch_id, b.name AS branch_name,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand,
              COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM branches b
       LEFT JOIN inventory_levels il ON il.branch_id = b.id AND il.product_id = $1
       ORDER BY b.name ASC`,
      [productId]
    );
    return res.rows.map(r => ({
      branchId: r.branch_id,
      branchName: r.branch_name,
      qtyOnHand: Number(r.qty_on_hand),
      reorderThreshold: Number(r.reorder_threshold),
    }));
  }

  async findByBranch(branchId: string): Promise<ProductRecord[]> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand, COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il ON il.product_id = p.id AND il.branch_id = $1
       ORDER BY p.name ASC`,
      [branchId]
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async findBySku(sku: string, branchId: string): Promise<ProductRecord | null> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand, COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il ON il.product_id = p.id AND il.branch_id = $1
       WHERE p.sku = $2 OR p.barcode = $2
       LIMIT 1`,
      [branchId, sku]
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
              p.category, p.icon_emoji, p.aisle_bin_location,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand, COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il ON il.product_id = p.id AND il.branch_id = $1
       WHERE p.barcode = $2
       LIMIT 1`,
      [branchId, barcode]
    );
    if (res.rows.length === 0) return null;
    const prod = this.mapRow(res.rows[0]);
    prod.branchStock = await this.getProductBranchStock(prod.id);
    return prod;
  }

  async restockProduct(branchId: string, productId: string, qty: number): Promise<{ newQty: number }> {
    // Upsert inventory level if not existing for this branch
    const check = await this.client.query(
      `SELECT id FROM inventory_levels WHERE branch_id = $1 AND product_id = $2`,
      [branchId, productId]
    );
    if (check.rows.length === 0) {
      const pRes = await this.client.query(`SELECT tenant_id FROM products WHERE id = $1`, [productId]);
      if (pRes.rows.length === 0) throw new Error(`Product ${productId} not found`);
      const tenantId = pRes.rows[0].tenant_id;
      const ins = await this.client.query(
        `INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
         VALUES ($1, $2, $3, $4, 5)
         RETURNING qty_on_hand`,
        [tenantId, productId, branchId, qty]
      );
      return { newQty: Number(ins.rows[0].qty_on_hand) };
    }

    const res = await this.client.query(
      `UPDATE inventory_levels
       SET qty_on_hand = qty_on_hand + $1, updated_at = NOW()
       WHERE branch_id = $2 AND product_id = $3
       RETURNING qty_on_hand`,
      [qty, branchId, productId]
    );
    return { newQty: Number(res.rows[0].qty_on_hand) };
  }

  async deductStock(branchId: string, productIdOrSku: string, qty: number): Promise<{ remainingQty: number; belowThreshold: boolean }> {
    let pid = productIdOrSku;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productIdOrSku);
    if (!isUuid) {
      const pRes = await this.client.query(`SELECT id FROM products WHERE sku = $1 LIMIT 1`, [productIdOrSku]);
      if (pRes.rows.length > 0) pid = pRes.rows[0].id;
    }

    // Row-level lock (FOR UPDATE) prevents concurrent checkout race conditions (NFR-PERF-02)
    const lockRes = await this.client.query(
      `SELECT id, qty_on_hand, reorder_threshold FROM inventory_levels
       WHERE branch_id = $1 AND product_id = $2
       FOR UPDATE`,
      [branchId, pid]
    );
    if (lockRes.rows.length === 0) throw new Error(`Inventory record not found for product ${productIdOrSku} at this branch`);
    const row = lockRes.rows[0];
    if (row.qty_on_hand < qty) {
      throw new Error(`Insufficient stock for product (On hand: ${row.qty_on_hand}, Requested: ${qty})`);
    }
    const newQty = row.qty_on_hand - qty;
    await this.client.query(`UPDATE inventory_levels SET qty_on_hand = $1, updated_at = NOW() WHERE id = $2`, [newQty, row.id]);
    return { remainingQty: newQty, belowThreshold: newQty <= row.reorder_threshold };
  }

  async markSerialSold(serialImei: string, warrantyMonths = 12, productId?: string, branchId?: string): Promise<string> {
    const res = await this.client.query(
      `UPDATE product_serials
       SET status = 'SOLD', warranty_expiry = (CURRENT_DATE + ($2 || ' months')::INTERVAL)::DATE
       WHERE serial_imei = $1 AND status = 'IN_STOCK'
       RETURNING id`,
      [serialImei, warrantyMonths]
    );
    if (res.rows.length > 0) {
      return res.rows[0].id;
    }
    // Auto-record serial if entered/scanned dynamically at checkout
    if (productId && branchId) {
      let pid = productId;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
      if (!isUuid) {
        const pRes = await this.client.query(`SELECT id, tenant_id FROM products WHERE sku = $1 LIMIT 1`, [productId]);
        if (pRes.rows.length > 0) pid = pRes.rows[0].id;
      }
      const pRes = await this.client.query(`SELECT tenant_id FROM products WHERE id = $1`, [pid]);
      const tenantId = pRes.rows[0]?.tenant_id || '11111111-1111-1111-1111-111111111111';
      const ins = await this.client.query(
        `INSERT INTO product_serials (tenant_id, product_id, branch_id, serial_imei, status, warranty_expiry)
         VALUES ($1, $2, $3, $4, 'SOLD', (CURRENT_DATE + ($5 || ' months')::INTERVAL)::DATE)
         ON CONFLICT (serial_imei) DO UPDATE
         SET status = 'SOLD', warranty_expiry = (CURRENT_DATE + ($5 || ' months')::INTERVAL)::DATE
         RETURNING id`,
        [tenantId, pid, branchId, serialImei, warrantyMonths]
      );
      return ins.rows[0].id;
    }
    return 'SERIAL-' + Date.now();
  }

  async assignBarcode(productId: string, barcode: string, source: string): Promise<void> {
    await this.client.query(
      `UPDATE products
       SET barcode = $1, barcode_source = $2, barcode_assigned_at = NOW()
       WHERE id = $3`,
      [barcode, source, productId]
    );
  }

  async findProductsWithoutBarcodes(): Promise<ProductRecord[]> {
    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location,
              0 AS qty_on_hand, 5 AS reorder_threshold
       FROM products p
       WHERE p.barcode IS NULL OR p.barcode = ''
       ORDER BY p.created_at ASC`
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async findAllWithBarcodeInfo(filters?: BarcodeFilters): Promise<ProductRecord[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    const branchId = filters?.branchId || '22222222-2222-2222-2222-222222222222';
    params.push(branchId);
    const branchParam = paramIdx++;

    if (filters?.search) {
      conditions.push(`(LOWER(p.name) LIKE $${paramIdx} OR LOWER(p.sku) LIKE $${paramIdx} OR LOWER(COALESCE(p.barcode, '')) LIKE $${paramIdx})`);
      params.push(`%${filters.search.toLowerCase()}%`);
      paramIdx++;
    }
    if (filters?.source && filters.source !== 'ALL') {
      if (filters.source === 'HAS') {
        conditions.push(`(p.barcode IS NOT NULL AND p.barcode != '')`);
      } else if (filters.source === 'NONE') {
        conditions.push(`(p.barcode IS NULL OR p.barcode = '')`);
      } else {
        conditions.push(`p.barcode_source = $${paramIdx}`);
        params.push(filters.source);
        paramIdx++;
      }
    }
    if (filters?.category && filters.category !== 'All') {
      conditions.push(`p.category = $${paramIdx}`);
      params.push(filters.category);
      paramIdx++;
    }
    if (filters?.stockStatus && filters.stockStatus !== 'ALL') {
      if (filters.stockStatus === 'IN_STOCK') {
        conditions.push(`COALESCE(il.qty_on_hand, 0) > 0`);
      } else if (filters.stockStatus === 'LOW_STOCK') {
        conditions.push(`COALESCE(il.qty_on_hand, 0) > 0 AND COALESCE(il.qty_on_hand, 0) <= COALESCE(il.reorder_threshold, 5)`);
      } else if (filters.stockStatus === 'OUT_OF_STOCK') {
        conditions.push(`COALESCE(il.qty_on_hand, 0) <= 0`);
      }
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
    const limit = filters?.limit || 100;
    const offset = ((filters?.page || 1) - 1) * limit;

    const res = await this.client.query(
      `SELECT p.id, p.sku, p.barcode, p.barcode_source, p.barcode_assigned_at,
              p.name, p.product_type, p.base_price, p.cost_price,
              p.category, p.icon_emoji, p.aisle_bin_location,
              COALESCE(il.qty_on_hand, 0) AS qty_on_hand, COALESCE(il.reorder_threshold, 5) AS reorder_threshold
       FROM products p
       LEFT JOIN inventory_levels il ON il.product_id = p.id AND il.branch_id = $${branchParam}
       ${where}
       ORDER BY p.name ASC
       LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
      [...params, limit, offset]
    );

    const prods = res.rows.map((r) => this.mapRow(r));
    // Fetch branch stock summary for each product
    for (const p of prods) {
      p.branchStock = await this.getProductBranchStock(p.id);
    }
    return prods;
  }

  async createProduct(data: CreateProductData): Promise<ProductRecord> {
    const res = await this.client.query(
      `INSERT INTO products (tenant_id, sku, barcode, barcode_source, barcode_assigned_at, name, product_type, base_price, cost_price, category, icon_emoji)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, sku, barcode, barcode_source, barcode_assigned_at, name, product_type, base_price, cost_price, category, icon_emoji`,
      [
        data.tenantId,
        data.sku,
        data.barcode || null,
        data.barcodeSource || (data.barcode ? 'MANUAL' : 'NONE'),
        data.barcode ? new Date() : null,
        data.name,
        data.productType,
        data.basePrice,
        data.costPrice,
        data.category,
        data.iconEmoji || '📦',
      ]
    );
    const r = res.rows[0];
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
      qtyOnHand: 0,
      reorderThreshold: 5,
    };
  }

  async updateProduct(productId: string, data: UpdateProductData): Promise<ProductRecord> {
    const fields: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (data.name !== undefined) { fields.push(`name = $${idx++}`); values.push(data.name); }
    if (data.sku !== undefined) { fields.push(`sku = $${idx++}`); values.push(data.sku); }
    if (data.barcode !== undefined) { fields.push(`barcode = $${idx++}`); values.push(data.barcode); }
    if (data.barcodeSource !== undefined) { fields.push(`barcode_source = $${idx++}`); values.push(data.barcodeSource); }
    if (data.barcode !== undefined) { fields.push(`barcode_assigned_at = NOW()`); }
    if (data.productType !== undefined) { fields.push(`product_type = $${idx++}`); values.push(data.productType); }
    if (data.basePrice !== undefined) { fields.push(`base_price = $${idx++}`); values.push(data.basePrice); }
    if (data.costPrice !== undefined) { fields.push(`cost_price = $${idx++}`); values.push(data.costPrice); }
    if (data.category !== undefined) { fields.push(`category = $${idx++}`); values.push(data.category); }
    if (data.iconEmoji !== undefined) { fields.push(`icon_emoji = $${idx++}`); values.push(data.iconEmoji); }
    if (data.aisleBinLocation !== undefined) { fields.push(`aisle_bin_location = $${idx++}`); values.push(data.aisleBinLocation); }

    if (fields.length === 0) {
      const current = await this.client.query(`SELECT * FROM products WHERE id = $1`, [productId]);
      if (current.rows.length === 0) throw new Error(`Product ${productId} not found`);
      return this.mapRow(current.rows[0]);
    }

    values.push(productId);
    const res = await this.client.query(
      `UPDATE products SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (res.rows.length === 0) throw new Error(`Product ${productId} not found`);
    return this.mapRow(res.rows[0]);
  }

  async createInventoryLevel(branchId: string, productId: string, qty: number): Promise<void> {
    const pRes = await this.client.query(`SELECT tenant_id FROM products WHERE id = $1`, [productId]);
    if (pRes.rows.length === 0) throw new Error(`Product ${productId} not found`);
    await this.client.query(
      `INSERT INTO inventory_levels (tenant_id, product_id, branch_id, qty_on_hand, reorder_threshold)
       VALUES ($1, $2, $3, $4, 5)
       ON CONFLICT (product_id, branch_id) DO UPDATE SET qty_on_hand = inventory_levels.qty_on_hand + $4`,
      [pRes.rows[0].tenant_id, productId, branchId, qty]
    );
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
      qtyOnHand: Number(r.qty_on_hand),
      reorderThreshold: Number(r.reorder_threshold),
    };
  }
}
