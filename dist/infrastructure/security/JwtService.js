"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JwtService = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const env_1 = require("../../config/env");
/**
 * JWT issuing/verification only. Refresh-token persistence and rotation live in
 * TokenService so logout and context switches can be revoked server-side.
 */
class JwtService {
    static signAccess(payload) {
        return jsonwebtoken_1.default.sign({ ...payload, ptype: 'access' }, env_1.env.accessSecret, {
            expiresIn: env_1.env.accessTtlSeconds,
            issuer: 'omniretail',
            audience: 'omniretail-app',
        });
    }
    static signRefresh(payload) {
        return jsonwebtoken_1.default.sign({ ...payload, ptype: 'refresh' }, env_1.env.refreshSecret, {
            expiresIn: `${env_1.env.refreshTtlDays}d`,
            issuer: 'omniretail',
            audience: 'omniretail-refresh',
        });
    }
    static verifyAccess(token) {
        const decoded = jsonwebtoken_1.default.verify(token, env_1.env.accessSecret, {
            issuer: 'omniretail',
            audience: 'omniretail-app',
        });
        if (decoded.ptype !== 'access')
            throw new Error('Not an access token.');
        return decoded;
    }
    static verifyRefresh(token) {
        const decoded = jsonwebtoken_1.default.verify(token, env_1.env.refreshSecret, {
            issuer: 'omniretail',
            audience: 'omniretail-refresh',
        });
        if (decoded.ptype !== 'refresh')
            throw new Error('Not a refresh token.');
        return decoded;
    }
}
exports.JwtService = JwtService;
