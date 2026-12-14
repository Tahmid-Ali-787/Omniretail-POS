"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RmaService = void 0;
class RmaValidator {
    next;
    setNext(handler) { this.next = handler; return handler; }
}
class ReturnWindowValidator extends RmaValidator {
    validate(req) {
        const days = (Date.now() - req.purchaseDate.getTime()) / (1000 * 60 * 60 * 24);
        if (days > 30)
            throw new Error(`RMA Denied: Purchase was ${Math.floor(days)} days ago (30-day limit exceeded).`);
        this.next?.validate(req);
    }
}
class SerialFraudValidator extends RmaValidator {
    validate(req) {
        if (req.expectedSerial && req.expectedSerial !== req.presentedSerial) {
            throw new Error(`RMA Denied: Serial mismatch (Expected '${req.expectedSerial}', got '${req.presentedSerial}').`);
        }
        this.next?.validate(req);
    }
}
class RmaService {
    static processReturn(req) {
        const chain = new ReturnWindowValidator();
        chain.setNext(new SerialFraudValidator());
        chain.validate(req);
        return { rmaId: `RMA-${Date.now()}`, orderId: req.orderId, status: 'APPROVED_FOR_REFUND', processedAt: new Date().toISOString() };
    }
}
exports.RmaService = RmaService;
