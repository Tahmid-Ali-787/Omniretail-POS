import { Order } from '../types';

export interface IOrderState {
  park(order: Order): void;
  complete(order: Order): void;
  refund(order: Order): void;
}

export class DraftState implements IOrderState {
  park(order: Order) { order.stateName = 'PARKED'; }
  complete(order: Order) { order.stateName = 'COMPLETED'; }
  refund() { throw new Error('Illegal transition: Cannot refund a DRAFT order.'); }
}

export class CompletedState implements IOrderState {
  park() { throw new Error('Illegal transition: Cannot park a COMPLETED order.'); }
  complete() { throw new Error('Order is already COMPLETED.'); }
  refund(order: Order) { order.stateName = 'RETURNED'; }
}
