export interface IReceiptPrinter {
  printReceipt(text: string): Promise<{ printed: boolean; bytesSent: number }>;
  kickCashDrawer(): Promise<{ kicked: boolean; pulseCommand: string }>;
}

export class EscPosThermalPrinter implements IReceiptPrinter {
  async printReceipt(text: string) {
    return { printed: true, bytesSent: Buffer.from(text, 'utf-8').length };
  }
  async kickCashDrawer() {
    return { kicked: true, pulseCommand: '0x1B 0x70 0x00 0x19 0xFA' };
  }
}
