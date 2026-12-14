"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CompleteSaleCommand = void 0;
/**
 * Encapsulates a server-authoritative sale as a command so it can be queued,
 * retried or audited like the other domain commands.
 */
class CompleteSaleCommand {
    checkout;
    tenantId;
    actor;
    input;
    constructor(checkout, tenantId, actor, input) {
        this.checkout = checkout;
        this.tenantId = tenantId;
        this.actor = actor;
        this.input = input;
    }
    async execute() {
        return this.checkout.checkout(this.tenantId, this.actor, this.input);
    }
}
exports.CompleteSaleCommand = CompleteSaleCommand;
