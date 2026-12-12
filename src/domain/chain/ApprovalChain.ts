export interface ApprovalRequest {
  discountPercent: number;
  managerPin?: string;
}

export abstract class ApprovalHandler {
  protected next?: ApprovalHandler;
  setNext(handler: ApprovalHandler): ApprovalHandler {
    this.next = handler;
    return handler;
  }
  abstract handle(req: ApprovalRequest): boolean;
}

export class CashierLimitHandler extends ApprovalHandler {
  handle(req: ApprovalRequest): boolean {
    if (req.discountPercent <= 10) return true;
    return this.next ? this.next.handle(req) : false;
  }
}

export class ManagerPinHandler extends ApprovalHandler {
  constructor(private validPin = '123456') { super(); }
  handle(req: ApprovalRequest): boolean {
    if (req.managerPin === this.validPin) return true;
    throw new Error('Manager 6-digit PIN override required for discounts > 10%.');
  }
}
