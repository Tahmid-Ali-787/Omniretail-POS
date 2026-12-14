"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ManagerPinHandler = exports.CashierLimitHandler = exports.ApprovalHandler = void 0;
class ApprovalHandler {
    next;
    setNext(handler) {
        this.next = handler;
        return handler;
    }
}
exports.ApprovalHandler = ApprovalHandler;
class CashierLimitHandler extends ApprovalHandler {
    handle(req) {
        if (req.discountPercent <= 10)
            return true;
        return this.next ? this.next.handle(req) : false;
    }
}
exports.CashierLimitHandler = CashierLimitHandler;
class ManagerPinHandler extends ApprovalHandler {
    validPin;
    constructor(validPin = '123456') {
        super();
        this.validPin = validPin;
    }
    handle(req) {
        if (req.managerPin === this.validPin)
            return true;
        throw new Error('Manager 6-digit PIN override required for discounts > 10%.');
    }
}
exports.ManagerPinHandler = ManagerPinHandler;
