"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductFactory = void 0;
class ProductFactory {
    static createProduct(type, data) {
        switch (type) {
            case 'MATRIX':
                return {
                    sku: data.sku,
                    name: data.name,
                    basePrice: data.basePrice,
                    type: 'MATRIX',
                    metadata: { size: data.size || 'M', color: data.color || 'Black' },
                };
            case 'SERIALIZED':
                return {
                    sku: data.sku,
                    name: data.name,
                    basePrice: data.basePrice,
                    type: 'SERIALIZED',
                    metadata: { serialImei: data.serialImei, warrantyMonths: data.warrantyMonths || 12 },
                };
            case 'TRADE_IN':
                const gradeMultiplier = { MINT: 0.7, GOOD: 0.5, REFURBISHED: 0.35 };
                const mult = gradeMultiplier[data.grade] ?? 0.5;
                return {
                    sku: data.sku,
                    name: `${data.name} (${data.grade})`,
                    basePrice: Number((data.basePrice * mult).toFixed(2)),
                    type: 'TRADE_IN',
                    metadata: { grade: data.grade },
                };
            default:
                return {
                    sku: data.sku,
                    name: data.name,
                    basePrice: data.basePrice,
                    type: 'STANDARD',
                    metadata: { aisleBin: data.aisleBin || 'A1' },
                };
        }
    }
}
exports.ProductFactory = ProductFactory;
