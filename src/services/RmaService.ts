export interface RmaRequest {
  orderId: string;
  purchaseDate: Date;
  expectedSerial?: string;
  presentedSerial?: string;
  reason: string;
}

abstract class RmaValidator {
  protected next?: RmaValidator;
  setNext(handler: RmaValidator): RmaValidator { this.next = handler; return handler; }
  abstract validate(req: RmaRequest): void;
}

class ReturnWindowValidator extends RmaValidator {
  validate(req: RmaRequest): void {
    const days = (Date.now() - req.purchaseDate.getTime()) / (1000 * 60 * 60 * 24);
    if (days > 30) throw new Error(`RMA Denied: Purchase was ${Math.floor(days)} days ago (30-day limit exceeded).`);
    this.next?.validate(req);
  }
}

class SerialFraudValidator extends RmaValidator {
  validate(req: RmaRequest): void {
    if (req.expectedSerial && req.expectedSerial !== req.presentedSerial) {
      throw new Error(`RMA Denied: Serial mismatch (Expected '${req.expectedSerial}', got '${req.presentedSerial}').`);
    }
    this.next?.validate(req);
  }
}

export class RmaService {
  static processReturn(req: RmaRequest) {
    const chain = new ReturnWindowValidator();
    chain.setNext(new SerialFraudValidator());
    chain.validate(req);
    return { rmaId: `RMA-${Date.now()}`, orderId: req.orderId, status: 'APPROVED_FOR_REFUND', processedAt: new Date().toISOString() };
  }
}
