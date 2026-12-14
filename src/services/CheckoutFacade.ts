import crypto from 'crypto';
import { Order, LineItem, CustomerTier } from '../domain/types';
import { PricingContext, VIPTierStrategy } from '../domain/strategy/DiscountStrategy';
import { OrderEventBus } from '../domain/observer/OrderEventBus';
import { ReceiptBuilder } from '../domain/builder/ReceiptBuilder';
import { ExtendedWarrantyDecorator, GiftWrapDecorator } from '../domain/decorator/SaleItemDecorator';
import { DraftState } from '../domain/state/OrderState';
import { UnitOfWork } from '../infrastructure/db/UnitOfWork';
import { HttpError } from '../infrastructure/db/pool';
import { verifyApprovalToken } from '../infrastructure/security/ApprovalToken';

export interface CheckoutItemInput {
  productId?: string;
  sku?: string;
  barcode?: string;
  qty: number;
  serialNumber?: string;
  addWarranty?: boolean;
  addGiftWrap?: boolean;
}

export interface CheckoutInput {
  branchId: string;
  items: CheckoutItemInput[];
  customerId?: string;
  paymentMethod?: 'CASH' | 'CARD' | 'WALLET' | 'GIFT_CARD';
  idempotencyKey: string;
  manualDiscountPercent?: number;
  approvalToken?: string;
  notes?: string;
  cashTendered?: number;
}

export interface CheckoutActor {
  userId: string;
  name: string;
  role: string;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const TIER_PERCENT: Record<string, number> = { VIP: 15, EMPLOYEE: 25 };

/**
 * Server-authoritative checkout.
 *
 * The browser sends only product identifiers, quantities and presentation
 * options. Prices, discounts, tax and stock always come from PostgreSQL.
 * The whole sale is one transaction, and idempotency keys make offline retries
 * safe: a replayed request returns the original sale instead of charging twice.
 */
export class CheckoutService {
  constructor(private eventBus: OrderEventBus) {}

  async checkout(tenantId: string, actor: CheckoutActor, input: CheckoutInput) {
    const idempotencyKey = String(input.idempotencyKey || '').trim();
    if (idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new HttpError(400, 'A valid idempotencyKey is required for every sale.', 'IDEMPOTENCY_REQUIRED');
    }
    if (!isUuid(input.branchId)) throw new HttpError(400, 'branchId must be a valid branch.');
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new HttpError(400, 'A sale must contain at least one item.');
    }
    if (input.items.length > 200) throw new HttpError(400, 'Too many line items in one sale.');

    const paymentMethod = (input.paymentMethod || 'CARD').toUpperCase();
    if (!['CASH', 'CARD', 'WALLET', 'GIFT_CARD'].includes(paymentMethod)) {
      throw new HttpError(400, 'Unsupported payment method.');
    }

    return UnitOfWork.execute(tenantId, async (uow) => {
      const replay = await uow.orders.findByIdempotencyKey(idempotencyKey);
      if (replay) {
        const summary = await uow.orders.findSummary(replay.id);
        return {
          order: this.toClientOrder(summary),
          receipt: replay.receiptText,
          idempotentReplay: true,
          changeDue: 0,
        };
      }

      const [branch, settings] = await Promise.all([
        uow.sql(`SELECT id, name FROM branches WHERE id=$1 AND tenant_id=$2 AND is_active=TRUE`, [input.branchId, tenantId]),
        uow.sql(
          `SELECT tax_rate, currency, receipt_footer, cashier_max_discount,
                  manager_discount_limit, warranty_price, gift_wrap_price
           FROM tenant_settings WHERE tenant_id=$1`,
          [tenantId]
        ),
      ]);
      if (!branch.rows[0]) throw new HttpError(400, 'That branch does not belong to this shop.');
      const cfg = settings.rows[0] || {
        tax_rate: 0.08, currency: 'BDT', receipt_footer: 'Thank you!',
        cashier_max_discount: 10, manager_discount_limit: 100,
        warranty_price: 29.99, gift_wrap_price: 4.99,
      };

      let customerTier: CustomerTier = 'STANDARD';
      let customerName: string | null = null;
      if (input.customerId) {
        if (!isUuid(input.customerId)) throw new HttpError(400, 'Invalid customer id.');
        const cust = await uow.sql(
          `SELECT id, name, tier FROM customers WHERE id=$1 AND tenant_id=$2 AND is_active=TRUE`,
          [input.customerId, tenantId]
        );
        if (!cust.rows[0]) throw new HttpError(400, 'Customer not found in this shop.');
        customerTier = cust.rows[0].tier;
        customerName = cust.rows[0].name;
      }

      // Aggregate quantities per product so two lines of the same SKU cannot
      // together exceed available stock.
      const resolved: {
        product: any;
        qty: number;
        serialNumber?: string;
        addWarranty: boolean;
        addGiftWrap: boolean;
      }[] = [];
      const qtyByProduct = new Map<string, number>();

      for (const raw of input.items) {
        const qty = Math.floor(Number(raw.qty));
        if (!Number.isFinite(qty) || qty < 1 || qty > 10000) {
          throw new HttpError(400, 'Each item quantity must be between 1 and 10000.');
        }
        let product = null;
        if (isUuid(raw.productId)) product = await uow.products.findById(raw.productId);
        if (!product && raw.sku) product = await uow.products.findBySku(String(raw.sku), input.branchId);
        if (!product && raw.barcode) product = await uow.products.findByBarcode(String(raw.barcode), input.branchId);
        if (!product) {
          throw new HttpError(400, `Product not found in this shop: ${raw.sku || raw.barcode || raw.productId || 'unknown'}.`);
        }
        if (product.productType === 'SERIALIZED' && !raw.serialNumber) {
          throw new HttpError(400, `Serial/IMEI is required for ${product.name}.`);
        }
        const previous = qtyByProduct.get(product.id) || 0;
        qtyByProduct.set(product.id, previous + qty);
        resolved.push({
          product,
          qty,
          serialNumber: raw.serialNumber ? String(raw.serialNumber).trim() : undefined,
          addWarranty: !!raw.addWarranty,
          addGiftWrap: !!raw.addGiftWrap,
        });
      }

      // Lock and validate stock before calculating anything financial.
      for (const [productId, totalQty] of qtyByProduct) {
        const stock = await uow.products.getStockForUpdate(input.branchId, productId);
        if (!stock) {
          const p = resolved.find((r) => r.product.id === productId)!;
          throw new HttpError(409, `${p.product.name} has no inventory record at this branch.`);
        }
        if (stock.qtyOnHand < totalQty) {
          const p = resolved.find((r) => r.product.id === productId)!;
          throw new HttpError(409, `Insufficient stock for ${p.product.name}: ${stock.qtyOnHand} available, ${totalQty} requested.`, 'INSUFFICIENT_STOCK');
        }
      }

      const items: LineItem[] = [];
      for (const line of resolved) {
        const decorators: string[] = [];
        let item: LineItem = {
          productId: line.product.id,
          sku: line.product.sku,
          name: line.product.name,
          unitPrice: round2(line.product.basePrice),
          qty: line.qty,
          serialNumber: line.serialNumber,
          getPrice: () => round2(line.product.basePrice),
          getDescription: () =>
            line.serialNumber ? `${line.product.name} [SN:${line.serialNumber}]` : line.product.name,
        };
        if (line.addWarranty) {
          item = new ExtendedWarrantyDecorator(item, Number(cfg.warranty_price));
          decorators.push('ExtendedWarranty');
        }
        if (line.addGiftWrap) {
          item = new GiftWrapDecorator(item, Number(cfg.gift_wrap_price));
          decorators.push('GiftWrap');
        }
        (item as any).decorators = decorators;
        items.push(item);
      }

      const subtotal = round2(items.reduce((sum, i) => sum + i.getPrice() * i.qty, 0));
      if (!Number.isFinite(subtotal) || subtotal <= 0) {
        throw new HttpError(400, 'Sale total must be greater than zero.');
      }

      const requestedPercent = Math.min(Math.max(Number(input.manualDiscountPercent) || 0, 0), 100);
      const cashierLimit = Number(cfg.cashier_max_discount ?? 10);
      const managerLimit = Number(cfg.manager_discount_limit ?? 100);
      const isManagerPlus = ['TENANT_OWNER', 'STORE_MANAGER', 'SUPER_ADMIN'].includes(actor.role);
      const allowedWithoutApproval = isManagerPlus ? managerLimit : cashierLimit;

      if (requestedPercent > allowedWithoutApproval) {
        const approval = verifyApprovalToken(input.approvalToken, {
          tenantId,
          actorUserId: actor.userId,
          action: 'MANUAL_DISCOUNT_OVERRIDE',
          percent: requestedPercent,
        });
        if (!approval) {
          throw new HttpError(
            403,
            `A manager PIN authorization is required for discounts above ${allowedWithoutApproval}%.`,
            'DISCOUNT_APPROVAL_REQUIRED'
          );
        }
      }

      const tierPercent = TIER_PERCENT[customerTier] || 0;
      const discountPercent = Math.max(tierPercent, requestedPercent);
      const discountTotal = round2((subtotal * discountPercent) / 100);
      const taxable = round2(subtotal - discountTotal);
      const taxRate = Number(cfg.tax_rate ?? 0.08);
      const taxTotal = round2(taxable * taxRate);
      const grandTotal = round2(taxable + taxTotal);

      const order: Order = {
        id: crypto.randomUUID(),
        tenantId,
        branchId: input.branchId,
        cashierId: actor.userId,
        customerId: input.customerId,
        customerTier,
        items,
        stateName: 'DRAFT',
        subtotal,
        discountTotal,
        taxTotal,
        grandTotal,
        createdAt: new Date(),
      };
      (order as any).paymentMethod = paymentMethod;
      new DraftState().complete(order);

      // Deduct stock and record the movement for every line.
      for (const line of resolved) {
        await uow.products.deductStock(input.branchId, line.product.id, line.qty);
        await uow.sql(
          `INSERT INTO inventory_movements
             (tenant_id, branch_id, product_id, qty_delta, reason, reference_id, user_id, note)
           VALUES ($1,$2,$3,$4,'SALE',$5,$6,$7)`,
          [tenantId, input.branchId, line.product.id, -line.qty, order.id, actor.userId,
           `Sale ${order.id}`]
        );
        if (line.serialNumber) {
          await uow.products.markSerialSold(line.serialNumber, 12, line.product.id, input.branchId);
        }
      }

      const receipt = new ReceiptBuilder(String(cfg.currency || 'BDT') === 'BDT' ? '৳' : '$')
        .addHeader('OmniRetail', branch.rows[0].name)
        .addLineItems(order)
        .addTotals(order)
        .addFooter(order.id)
        .build();

      const saved = await uow.orders.save(order, receipt, {
        idempotencyKey,
        cashierName: actor.name,
        taxRate,
        notes: input.notes ? String(input.notes).slice(0, 500) : undefined,
      });

      await uow.sql(
        `INSERT INTO order_payments (tenant_id, order_id, method, amount, reference)
         VALUES ($1,$2,$3,$4,$5)`,
        [tenantId, saved.id, paymentMethod, grandTotal, idempotencyKey]
      );

      if (input.customerId) {
        await uow.sql(
          `UPDATE customers
           SET loyalty_points = loyalty_points + $3, updated_at = NOW()
           WHERE id=$1 AND tenant_id=$2`,
          [input.customerId, tenantId, Math.floor(grandTotal)]
        );
      }

      await uow.audit.append({
        tenantId,
        userId: actor.userId,
        actionType: 'SALE_COMPLETED',
        entityId: saved.id,
        payloadSnapshot: {
          branchId: input.branchId,
          paymentMethod,
          subtotal,
          discountPercent,
          discountTotal,
          taxTotal,
          grandTotal,
          itemCount: items.length,
          idempotencyKey,
          customerId: input.customerId || null,
          customerName,
        },
      });

      const summary = await uow.orders.findSummary(saved.id);
      const cashTendered = input.cashTendered ? Number(input.cashTendered) : undefined;
      const changeDue = paymentMethod === 'CASH' && cashTendered && cashTendered > grandTotal
        ? round2(cashTendered - grandTotal)
        : 0;

      // Observers are intentionally non-authoritative and best-effort.
      try {
        await this.eventBus.notify(order);
      } catch (err: any) {
        console.warn('[checkout] observer failed:', err.message);
      }

      return {
        order: this.toClientOrder(summary),
        receipt,
        idempotentReplay: false,
        changeDue,
      };
    });
  }

  private toClientOrder(r: any) {
    if (!r) return null;
    return {
      id: r.id,
      branchId: r.branch_id,
      branchName: r.branch_name,
      cashierId: r.cashier_id,
      cashierName: r.cashier_name,
      customerId: r.customer_id,
      customerTier: r.customer_tier,
      stateName: r.order_state,
      subtotal: Number(r.subtotal),
      discountTotal: Number(r.discount_total),
      taxTotal: Number(r.tax_total),
      grandTotal: Number(r.grand_total),
      taxRate: Number(r.tax_rate ?? 0.08),
      paymentMethod: r.payment_method,
      createdAt: r.created_at,
      items: (r.items || []).map((i: any) => ({
        productId: i.productId,
        sku: i.sku,
        name: i.name,
        qty: Number(i.qty),
        unitPrice: Number(i.unitPrice),
        lineTotal: Number(i.lineTotal),
        decorators: i.decorators || [],
      })),
      receiptText: r.receipt_text,
    };
  }
}

/** Backwards-compatible facade name used elsewhere in the codebase. */
export class CheckoutFacade {
  private service: CheckoutService;
  constructor(eventBus: OrderEventBus) {
    this.service = new CheckoutService(eventBus);
  }
  checkout(tenantId: string, actor: CheckoutActor, input: CheckoutInput) {
    return this.service.checkout(tenantId, actor, input);
  }
}
