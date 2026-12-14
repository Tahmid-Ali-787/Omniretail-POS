"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueApprovalToken = issueApprovalToken;
exports.verifyApprovalToken = verifyApprovalToken;
const crypto_1 = __importDefault(require("crypto"));
const env_1 = require("../../config/env");
function sign(data) {
    return crypto_1.default.createHmac('sha256', env_1.env.accessSecret).update(data).digest('base64url');
}
function issueApprovalToken(payload, ttlSeconds = 600) {
    const full = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds };
    const body = Buffer.from(JSON.stringify(full)).toString('base64url');
    return `${body}.${sign(body)}`;
}
function verifyApprovalToken(token, expected) {
    if (!token || !token.includes('.'))
        return null;
    const [body, signature] = token.split('.');
    if (!body || !signature)
        return null;
    const expectedSignature = sign(body);
    if (expectedSignature.length !== signature.length ||
        !crypto_1.default.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(signature))) {
        return null;
    }
    let payload;
    try {
        payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    }
    catch {
        return null;
    }
    if (payload.exp * 1000 < Date.now())
        return null;
    if (payload.tenantId !== expected.tenantId)
        return null;
    if (payload.actorUserId !== expected.actorUserId)
        return null;
    if (payload.action !== expected.action)
        return null;
    if (expected.percent !== undefined && Number(payload.percent) < Number(expected.percent))
        return null;
    return payload;
}
