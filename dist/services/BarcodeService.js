"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BarcodeService = void 0;
const UnitOfWork_1 = require("../infrastructure/db/UnitOfWork");
class BarcodeService {
    /**
     * Generate a unique internal barcode string: POS + 9-digit zero-padded number.
     * Uses atomic DB counter — concurrency-safe.
     */
    static async generateBarcode(tenantId, uow) {
        const nextNum = await uow.barcodes.getNextNumber(tenantId);
        return 'POS' + String(nextNum).padStart(9, '0');
    }
    /**
     * Validate a barcode value: non-empty, reasonable length, no duplicates.
     */
    static async validateBarcode(barcode, uow, excludeProductId) {
        if (!barcode || barcode.trim().length === 0)
            return { valid: false, reason: 'Barcode cannot be empty' };
        const cleaned = barcode.trim();
        if (cleaned.length > 50)
            return { valid: false, reason: 'Barcode too long (max 50 characters)' };
        const existing = await uow.barcodes.findByBarcode(cleaned);
        if (existing && existing.productId !== excludeProductId) {
            return { valid: false, reason: `Barcode already assigned to product: ${existing.name} (${existing.sku})` };
        }
        return { valid: true };
    }
    /**
     * Assign a barcode to a product — either auto-generate or use a provided one.
     */
    static async assignToProduct(tenantId, productId, barcode, source, uow) {
        let finalBarcode = barcode?.trim() || null;
        if (!finalBarcode || source === 'INTERNAL') {
            finalBarcode = await BarcodeService.generateBarcode(tenantId, uow);
            source = 'INTERNAL';
        }
        else {
            const validation = await BarcodeService.validateBarcode(finalBarcode, uow, productId);
            if (!validation.valid)
                throw new Error(validation.reason);
        }
        await uow.products.assignBarcode(productId, finalBarcode, source);
        return finalBarcode;
    }
    /**
     * Regenerate internal barcode for an existing product.
     */
    static async regenerateBarcode(tenantId, productId, uow) {
        const newBarcode = await BarcodeService.generateBarcode(tenantId, uow);
        await uow.products.assignBarcode(productId, newBarcode, 'INTERNAL');
        return newBarcode;
    }
    /**
     * Migrate all products that don't have barcodes.
     * Idempotent — only assigns to products with NULL/empty barcode.
     */
    static async migrateExistingProducts(tenantId) {
        return UnitOfWork_1.UnitOfWork.execute(tenantId, async (uow) => {
            const stats = await uow.barcodes.getBarcodeStats();
            const missing = await uow.products.findProductsWithoutBarcodes();
            let newlyGenerated = 0;
            let failed = 0;
            for (const product of missing) {
                try {
                    await BarcodeService.assignToProduct(tenantId, product.id, null, 'INTERNAL', uow);
                    newlyGenerated++;
                }
                catch (e) {
                    failed++;
                }
            }
            return {
                totalProducts: stats.totalProducts,
                existingBarcodes: stats.withBarcode,
                newlyGenerated,
                duplicateConflicts: 0,
                failed,
            };
        });
    }
    /**
     * Generate a Code 128 barcode SVG string (pure implementation, no library needed).
     * Returns an SVG string that can be rendered in the browser or saved.
     */
    static generateBarcodeSVG(value, options) {
        const width = options?.width || 200;
        const height = options?.height || 80;
        const showText = options?.showText !== false;
        const textHeight = showText ? 20 : 0;
        const barHeight = height - textHeight;
        // Code 128B encoding
        const CODE128B_START = 104;
        const CODE128_STOP = 106;
        const PATTERNS = [
            [2, 1, 2, 2, 2, 2], [2, 2, 2, 1, 2, 2], [2, 2, 2, 2, 2, 1], [1, 2, 1, 2, 2, 3], [1, 2, 1, 3, 2, 2],
            [1, 3, 1, 2, 2, 2], [1, 2, 2, 2, 1, 3], [1, 2, 2, 3, 1, 2], [1, 3, 2, 2, 1, 2], [2, 2, 1, 2, 1, 3],
            [2, 2, 1, 3, 1, 2], [2, 3, 1, 2, 1, 2], [1, 1, 2, 2, 3, 2], [1, 2, 2, 1, 3, 2], [1, 2, 2, 2, 3, 1],
            [1, 1, 3, 2, 2, 2], [1, 2, 3, 1, 2, 2], [1, 2, 3, 2, 2, 1], [2, 2, 3, 2, 1, 1], [2, 2, 1, 1, 3, 2],
            [2, 2, 1, 2, 3, 1], [2, 1, 3, 2, 1, 2], [2, 2, 3, 1, 1, 2], [3, 1, 2, 1, 3, 1], [3, 1, 1, 2, 2, 2],
            [3, 2, 1, 1, 2, 2], [3, 2, 1, 2, 2, 1], [3, 1, 2, 2, 1, 2], [3, 2, 2, 1, 1, 2], [3, 2, 2, 2, 1, 1],
            [2, 1, 2, 1, 2, 3], [2, 1, 2, 3, 2, 1], [2, 3, 2, 1, 2, 1], [1, 1, 1, 3, 2, 3], [1, 3, 1, 1, 2, 3],
            [1, 3, 1, 3, 2, 1], [1, 1, 2, 3, 1, 3], [1, 3, 2, 1, 1, 3], [1, 3, 2, 3, 1, 1], [2, 1, 1, 3, 1, 3],
            [2, 3, 1, 1, 1, 3], [2, 3, 1, 3, 1, 1], [1, 1, 2, 1, 3, 3], [1, 1, 2, 3, 3, 1], [1, 3, 2, 1, 3, 1],
            [1, 1, 3, 1, 2, 3], [1, 1, 3, 3, 2, 1], [1, 3, 3, 1, 2, 1], [3, 1, 3, 1, 2, 1], [2, 1, 1, 3, 3, 1],
            [2, 3, 1, 1, 3, 1], [2, 1, 3, 1, 1, 3], [2, 1, 3, 3, 1, 1], [2, 1, 3, 1, 3, 1], [3, 1, 1, 1, 2, 3],
            [3, 1, 1, 3, 2, 1], [3, 3, 1, 1, 2, 1], [3, 1, 2, 1, 1, 3], [3, 1, 2, 3, 1, 1], [3, 3, 2, 1, 1, 1],
            [3, 1, 4, 1, 1, 1], [2, 2, 1, 4, 1, 1], [4, 3, 1, 1, 1, 1], [1, 1, 1, 2, 2, 4], [1, 1, 1, 4, 2, 2],
            [1, 2, 1, 1, 2, 4], [1, 2, 1, 4, 2, 1], [1, 4, 1, 1, 2, 2], [1, 4, 1, 2, 2, 1], [1, 1, 2, 2, 1, 4],
            [1, 1, 2, 4, 1, 2], [1, 2, 2, 1, 1, 4], [1, 2, 2, 4, 1, 1], [1, 4, 2, 1, 1, 2], [1, 4, 2, 2, 1, 1],
            [2, 4, 1, 2, 1, 1], [2, 2, 1, 1, 1, 4], [4, 1, 3, 1, 1, 1], [2, 4, 1, 1, 1, 2], [1, 3, 4, 1, 1, 1],
            [1, 1, 1, 2, 4, 2], [1, 2, 1, 1, 4, 2], [1, 2, 1, 2, 4, 1], [1, 1, 4, 2, 1, 2], [1, 2, 4, 1, 1, 2],
            [1, 2, 4, 2, 1, 1], [4, 1, 1, 2, 1, 2], [4, 2, 1, 1, 1, 2], [4, 2, 1, 2, 1, 1], [2, 1, 2, 1, 4, 1],
            [2, 1, 4, 1, 2, 1], [4, 1, 2, 1, 2, 1], [1, 1, 1, 1, 4, 3], [1, 1, 1, 3, 4, 1], [1, 3, 1, 1, 4, 1],
            [1, 1, 4, 1, 1, 3], [1, 1, 4, 3, 1, 1], [4, 1, 1, 1, 1, 3], [4, 1, 1, 3, 1, 1], [1, 1, 3, 1, 4, 1],
            [1, 1, 4, 1, 3, 1], [3, 1, 1, 1, 4, 1], [4, 1, 1, 1, 3, 1], [2, 1, 1, 4, 1, 2], [2, 1, 1, 2, 1, 4],
            [2, 1, 1, 2, 3, 2], [2, 3, 3, 1, 1, 1, 2]
        ];
        // Encode using Code 128B
        const codes = [CODE128B_START];
        let checksum = CODE128B_START;
        for (let i = 0; i < value.length; i++) {
            const code = value.charCodeAt(i) - 32;
            codes.push(code);
            checksum += code * (i + 1);
        }
        codes.push(checksum % 103);
        codes.push(CODE128_STOP);
        // Build bar pattern
        const bars = [];
        for (const code of codes) {
            const pattern = PATTERNS[code];
            for (let j = 0; j < pattern.length; j++) {
                bars.push(pattern[j]);
            }
        }
        // Calculate total modules
        const totalModules = bars.reduce((a, b) => a + b, 0);
        const quietZone = 10;
        const moduleWidth = (width - quietZone * 2) / totalModules;
        let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
        svg += `<rect width="100%" height="100%" fill="white"/>`;
        let x = quietZone;
        for (let i = 0; i < bars.length; i++) {
            const w = bars[i] * moduleWidth;
            if (i % 2 === 0) {
                // Even indices are bars (black)
                svg += `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${barHeight}" fill="black"/>`;
            }
            x += w;
        }
        if (showText) {
            svg += `<text x="${width / 2}" y="${height - 3}" text-anchor="middle" font-family="monospace" font-size="12" fill="black">${this.escapeXml(value)}</text>`;
        }
        svg += '</svg>';
        return svg;
    }
    static escapeXml(s) {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
}
exports.BarcodeService = BarcodeService;
