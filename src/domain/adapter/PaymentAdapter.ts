export interface PaymentResult {
  approved: boolean;
  transactionRef: string;
  method: string;
  amountCharged: number;
}

export interface IPaymentGateway {
  charge(amount: number, metadata?: Record<string, any>): Promise<PaymentResult>;
}

export class StripeTerminalAdapter implements IPaymentGateway {
  async charge(amount: number): Promise<PaymentResult> {
    return { approved: true, transactionRef: `ch_stripe_${Date.now()}`, method: 'CARD', amountCharged: amount };
  }
}

export class CashDrawerAdapter implements IPaymentGateway {
  async charge(amount: number): Promise<PaymentResult> {
    return { approved: true, transactionRef: `cash_${Date.now()}`, method: 'CASH', amountCharged: amount };
  }
}
