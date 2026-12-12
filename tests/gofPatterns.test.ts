import assert from 'assert';
import { CompositeBundle, LeafProduct } from '../src/domain/composite/InventoryComponent';
import { ExtendedWarrantyDecorator, GiftWrapDecorator } from '../src/domain/decorator/SaleItemDecorator';
import { BogoStrategy, PricingContext } from '../src/domain/strategy/DiscountStrategy';
import { DraftState } from '../src/domain/state/OrderState';
import { CashierLimitHandler, ManagerPinHandler } from '../src/domain/chain/ApprovalChain';
import { SaasService } from '../src/services/SaasService';
import { InventoryService } from '../src/services/InventoryService';
import { SplitPaymentService } from '../src/services/SplitPaymentService';
import { RmaService } from '../src/services/RmaService';
import { EndOfDayZReport } from '../src/services/CrmAndReportingService';

async function runTests() {
  console.log('Running OmniRetail POS Automated Verification Suite...');

  const matrix = InventoryService.generateApparelMatrix({
    parentSku: 'DJK', name: 'Denim Jacket', basePrice: 80, sizes: ['S', 'M', 'L', 'XL'], colors: ['Black', 'Indigo']
  });
  assert.strictEqual(matrix.length, 8);

  const consoleSku = new LeafProduct('PS5', 500, 10);
  const padSku = new LeafProduct('PAD', 70, 20);
  const bundle = new CompositeBundle('GAMER-BUNDLE', 40);
  bundle.add(consoleSku, 1);
  bundle.add(padSku, 2);
  assert.strictEqual(bundle.getPrice(), 600);
  bundle.deductStock(1);
  assert.strictEqual(consoleSku.qtyOnHand, 9);
  assert.strictEqual(padSku.qtyOnHand, 18);

  const base = { productId: '1', sku: 'PS5', name: 'PS5', unitPrice: 500, qty: 1, getPrice: () => 500, getDescription: () => 'PS5' };
  assert.strictEqual(new GiftWrapDecorator(new ExtendedWarrantyDecorator(base, 30), 5).getPrice(), 535);

  const pricing = new PricingContext(new BogoStrategy());
  const discount = pricing.calculateDiscount({
    id: '1', tenantId: 't', branchId: 'b', cashierId: 'c', customerTier: 'STANDARD',
    items: [{ ...base, unitPrice: 60, qty: 3 }], stateName: 'DRAFT',
    subtotal: 180, discountTotal: 0, taxTotal: 0, grandTotal: 180, createdAt: new Date()
  });
  assert.strictEqual(discount, 60);

  assert.throws(() => new DraftState().refund(), /Illegal transition/);

  const chain = new CashierLimitHandler();
  chain.setNext(new ManagerPinHandler('123456'));
  assert.strictEqual(chain.handle({ discountPercent: 10 }), true);
  assert.throws(() => chain.handle({ discountPercent: 15, managerPin: '000000' }));
  assert.strictEqual(chain.handle({ discountPercent: 15, managerPin: '123456' }), true);

  const tenant = SaasService.provisionTenant('Test Shop', 'GAMING', 'BASIC');
  assert.throws(() => SaasService.addBranch(tenant.tenantId, 'Branch 2'), /Plan limit reached/);

  const split = await SplitPaymentService.processSplitTenders(200, [
    { method: 'GIFT_CARD', amount: 50 },
    { method: 'CASH', amount: 100 },
    { method: 'CARD', amount: 50 },
  ]);
  assert.strictEqual(split.status, 'COMPLETED');

  assert.throws(() => RmaService.processReturn({
    orderId: 'ORD-1', purchaseDate: new Date(), expectedSerial: 'SN-111', presentedSerial: 'SN-999', reason: 'Defective'
  }), /Serial mismatch/);

  const zReport = new EndOfDayZReport().generate(500, 495, 1200, 96);
  assert.strictEqual((zReport.blindDrawerReconciliation as any).status, 'SHORTAGE');

  console.log('ALL 10 VERIFICATION SUITES PASSED SUCCESSFULLY!');
}

runTests().catch((err) => { console.error('TEST FAILED:', err); process.exit(1); });
