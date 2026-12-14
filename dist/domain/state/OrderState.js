"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CompletedState = exports.DraftState = void 0;
class DraftState {
    park(order) { order.stateName = 'PARKED'; }
    complete(order) { order.stateName = 'COMPLETED'; }
    refund() { throw new Error('Illegal transition: Cannot refund a DRAFT order.'); }
}
exports.DraftState = DraftState;
class CompletedState {
    park() { throw new Error('Illegal transition: Cannot park a COMPLETED order.'); }
    complete() { throw new Error('Order is already COMPLETED.'); }
    refund(order) { order.stateName = 'RETURNED'; }
}
exports.CompletedState = CompletedState;
