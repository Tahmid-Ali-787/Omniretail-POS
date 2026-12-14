"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CryptoService = void 0;
const crypto_1 = __importDefault(require("crypto"));
/**
 * Salted SHA-256 Hashing for Passwords & 6-Digit Manager PINs (NFR-SEC-02)
 */
class CryptoService {
    static hashSecret(plain) {
        const salt = crypto_1.default.randomBytes(16).toString('hex');
        const hash = crypto_1.default.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
        return `${salt}:${hash}`;
    }
    static verifySecret(plain, stored) {
        const parts = stored.split(':');
        if (parts.length !== 2)
            return false;
        const [salt, originalHash] = parts;
        const candidateHash = crypto_1.default.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
        return crypto_1.default.timingSafeEqual(Buffer.from(originalHash, 'hex'), Buffer.from(candidateHash, 'hex'));
    }
}
exports.CryptoService = CryptoService;
