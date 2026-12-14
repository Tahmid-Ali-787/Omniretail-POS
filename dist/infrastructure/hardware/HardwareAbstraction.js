"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EscPosThermalPrinter = void 0;
class EscPosThermalPrinter {
    async printReceipt(text) {
        return { printed: true, bytesSent: Buffer.from(text, 'utf-8').length };
    }
    async kickCashDrawer() {
        return { kicked: true, pulseCommand: '0x1B 0x70 0x00 0x19 0xFA' };
    }
}
exports.EscPosThermalPrinter = EscPosThermalPrinter;
