import { CashDrawerAdapter, IPaymentGateway, PaymentResult, StripeTerminalAdapter } from '../domain/adapter/PaymentAdapter';

export class GiftCardAdapter implements IPaymentGateway {
  async charge(amount: number): Promise<PaymentResult> {
    return { approved: true, transactionRef: `gc_${Date.now()}`, method: 'GIFT_CARD', amountCharged: amount };
  }
}

export interface TenderEntry {
  method: 'CASH' | 'CARD' | 'GIFT_CARD';
  amount: number;
}

export class SplitPaymentService {
  static async processSplitTenders(grandTotal: number, tenders: TenderEntry[]) {
    let remaining = Number(grandTotal.toFixed(2));
    const receipts: PaymentResult[] = [];
    for (const tender of tenders) {
      if (tender.amount <= 0) throw new Error('Tender amount must be positive.');
      const gateway: IPaymentGateway =
        tender.method === 'CARD' ? new StripeTerminalAdapter()
        : tender.method === 'GIFT_CARD' ? new GiftCardAdapter()
        : new CashDrawerAdapter();
      const result = await gateway.charge(tender.amount);
      if (!result.approved) throw new Error(`Tender failed for ${tender.method}`);
      receipts.push(result);
      remaining = Number((remaining - tender.amount).toFixed(2));
    }
    return remaining > 0
      ? { status: 'PARTIALLY_PAID', remainingBalance: remaining, receipts }
      : { status: 'COMPLETED', changeDue: Math.abs(remaining), receipts };
  }
}
