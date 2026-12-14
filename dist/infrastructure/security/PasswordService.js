"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PasswordService = void 0;
exports.sha256 = sha256;
exports.randomToken = randomToken;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const crypto_1 = __importDefault(require("crypto"));
const ROUNDS = Number(process.env.BCRYPT_ROUNDS || 12);
class PasswordService {
    static async hash(plain) {
        return bcryptjs_1.default.hash(plain, ROUNDS);
    }
    static async verify(plain, stored) {
        if (!stored)
            return false;
        if (PasswordService.isLegacyHash(stored))
            return PasswordService.verifyLegacy(plain, stored);
        if (!stored.startsWith('$2'))
            return false;
        return bcryptjs_1.default.compare(plain, stored);
    }
    static isLegacyHash(stored) {
        return /^[0-9a-f]{32}:[0-9a-f]{64}$/i.test(stored);
    }
    static verifyLegacy(plain, stored) {
        const [salt, original] = stored.split(':');
        if (!salt || !original)
            return false;
        const candidate = crypto_1.default.createHash('sha256').update(`${salt}:${plain}`).digest('hex');
        try {
            return crypto_1.default.timingSafeEqual(Buffer.from(original, 'hex'), Buffer.from(candidate, 'hex'));
        }
        catch {
            return false;
        }
    }
    static needsRehash(stored) {
        return PasswordService.isLegacyHash(stored);
    }
    /** Password policy: at least 8 chars with a letter and a number. */
    static validate(plain) {
        if (typeof plain !== 'string' || plain.length < 8)
            return 'Password must be at least 8 characters.';
        if (plain.length > 200)
            return 'Password is too long.';
        if (!/[A-Za-z]/.test(plain) || !/[0-9]/.test(plain))
            return 'Password must contain at least one letter and one number.';
        return null;
    }
    static async hashPin(pin) {
        return bcryptjs_1.default.hash(pin, ROUNDS);
    }
    static async verifyPin(pin, hash) {
        if (!hash)
            return false;
        if (PasswordService.isLegacyHash(hash))
            return PasswordService.verifyLegacy(pin, hash);
        if (!hash.startsWith('$2'))
            return false;
        return bcryptjs_1.default.compare(pin, hash);
    }
}
exports.PasswordService = PasswordService;
function sha256(value) {
    return crypto_1.default.createHash('sha256').update(value).digest('hex');
}
function randomToken(bytes = 32) {
    return crypto_1.default.randomBytes(bytes).toString('hex');
}
