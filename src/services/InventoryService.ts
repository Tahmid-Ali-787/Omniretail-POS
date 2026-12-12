import { ProductFactory, IProduct } from '../domain/factory/ProductFactory';

export class InventoryService {
  static generateApparelMatrix(params: { parentSku: string; name: string; basePrice: number; sizes: string[]; colors: string[] }): IProduct[] {
    const variants: IProduct[] = [];
    for (const size of params.sizes) {
      for (const color of params.colors) {
        const sku = `${params.parentSku}-${size.toUpperCase()}-${color.slice(0, 3).toUpperCase()}`;
        variants.push(ProductFactory.createProduct('MATRIX', { sku, name: `${params.name} (${size} / ${color})`, basePrice: params.basePrice, size, color }));
      }
    }
    return variants;
  }

  static evaluateTradeIn(sku: string, name: string, retailPrice: number, grade: 'MINT' | 'GOOD' | 'REFURBISHED') {
    const item = ProductFactory.createProduct('TRADE_IN', { sku, name, basePrice: retailPrice, grade });
    return { ...item, cashPayout: Number((item.basePrice * 0.8).toFixed(2)), storeCreditPayout: item.basePrice };
  }

  static buildThermalLabelZpl(sku: string, name: string, price: number): string {
    return ['^XA', `^FO20,20^A0N,28,28^FD${name.slice(0, 24)}^FS`, `^FO20,55^BY2^BCN,60,Y,N,N^FD${sku}^FS`, `^FO20,130^A0N,30,30^FD$${price.toFixed(2)}^FS`, '^XZ'].join('\n');
  }
}
