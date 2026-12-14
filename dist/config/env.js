"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
exports.validateEnv = validateEnv;
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
function required(name) {
    const value = process.env[name];
    if (!value)
        throw new Error(`Missing required environment variable: ${name}`);
    return value;
}
const isProd = process.env.NODE_ENV === 'production';
function secret(name, fallback) {
    const value = process.env[name];
    if (value && value.length >= 32)
        return value;
    if (isProd)
        throw new Error(`${name} must be set to a strong value (>= 32 characters) in production.`);
    return fallback;
}
exports.env = {
    nodeEnv: process.env.NODE_ENV || 'development',
    isProd,
    port: Number(process.env.PORT || 3000),
    databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/omniretail_pos',
    dbSsl: process.env.DB_SSL === 'true' || process.env.DATABASE_SSL === 'true',
    accessSecret: secret('JWT_ACCESS_SECRET', 'dev_only_access_secret_change_me_0123456789'),
    refreshSecret: secret('JWT_REFRESH_SECRET', 'dev_only_refresh_secret_change_me_0123456789'),
    accessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
    refreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS || 7),
    frontendUrls: (process.env.FRONTEND_URL || 'http://localhost:3000,http://localhost:5173')
        .split(',').map((s) => s.trim()).filter(Boolean),
    platformAdminEmail: process.env.PLATFORM_ADMIN_EMAIL,
    platformAdminPassword: process.env.PLATFORM_ADMIN_PASSWORD,
    platformAdminName: process.env.PLATFORM_ADMIN_NAME,
    ownerTenantId: process.env.OWNER_TENANT_ID,
    bootstrapped: process.env.BOOTSTRAP_DONE === 'true',
    appName: process.env.APP_NAME || 'OmniRetail',
};
function validateEnv() {
    // Triggers the production checks for secrets.
    secret('JWT_ACCESS_SECRET', exports.env.accessSecret);
    secret('JWT_REFRESH_SECRET', exports.env.refreshSecret);
    if (isProd && !process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL is required in production.');
    }
    if (isProd && (!process.env.FRONTEND_URL || process.env.FRONTEND_URL.includes('localhost'))) {
        // Not fatal: the API can run before the domain is confirmed, but make it visible.
        console.warn('[config] FRONTEND_URL is not configured for production CORS.');
    }
}
