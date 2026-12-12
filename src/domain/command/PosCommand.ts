import { CheckoutFacade } from '../../services/CheckoutFacade';
import { Order } from '../types';

export interface IPosCommand {
  execute(): Promise<any>;
}

export class CompleteSaleCommand implements IPosCommand {
  constructor(private facade: CheckoutFacade, private order: Order, private paymentMethod: 'CARD' | 'CASH') {}
  async execute() {
    return this.facade.processCheckout(this.order, this.paymentMethod);
  }
}
