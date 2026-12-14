import { CheckoutActor, CheckoutInput, CheckoutService } from '../../services/CheckoutFacade';

export interface IPosCommand {
  execute(): Promise<any>;
}

/**
 * Encapsulates a server-authoritative sale as a command so it can be queued,
 * retried or audited like the other domain commands.
 */
export class CompleteSaleCommand implements IPosCommand {
  constructor(
    private checkout: CheckoutService,
    private tenantId: string,
    private actor: CheckoutActor,
    private input: CheckoutInput,
  ) {}

  async execute() {
    return this.checkout.checkout(this.tenantId, this.actor, this.input);
  }
}
