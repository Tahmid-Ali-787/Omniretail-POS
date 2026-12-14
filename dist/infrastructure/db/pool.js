"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpError = exports.dbPool = void 0;
exports.query = query;
exports.platformQuery = platformQuery;
exports.withTenant = withTenant;
exports.withPlatformTransaction = withPlatformTransaction;
exports.isUuid = isUuid;
exports.assertUuid = assertUuid;
exports.toMoney = toMoney;
exports.toCents = toCents;
const pg_1 = require("pg");
const env_1 = require("../../config/env");
exports.dbPool = new pg_1.Pool({
    connectionString: env_1.env.databaseUrl,
    max: Number(process.env.DB_POOL_MAX || 20),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: env_1.env.dbSsl ? { rejectUnauthorized: false } : undefined,
});
exports.dbPool.on('error', (err) => {
    // Never log the connection string or credentials.
    console.error('[PostgreSQL Pool Error]', err.message);
});
async function query(text, params = []) {
    return exports.dbPool.query(text, params);
}
async function platformQuery(text, params = []) {
    // Platform/identity queries are intentionally not tenant-scoped, but they must
    // only be called from services that have already authorized a SUPER_ADMIN.
    return exports.dbPool.query(text, params);
}
/**
 * Runs a transaction with PostgreSQL tenant context set for RLS.
 * Every tenant-owned query in the callback must still explicitly filter by
 * tenant_id — RLS is defense-in-depth, not the only boundary.
 */
async function withTenant(tenantId, fn) {
    const client = await exports.dbPool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    }
    catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    }
    finally {
        client.release();
    }
}
async function withPlatformTransaction(fn) {
    const client = await exports.dbPool.connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    }
    catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    }
    finally {
        client.release();
    }
}
function isUuid(value) {
    return typeof value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
function assertUuid(value, label) {
    if (!isUuid(value))
        throw new HttpError(400, `${label} must be a valid UUID.`);
    return value;
}
class HttpError extends Error {
    status;
    code;
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
        this.name = 'HttpError';
    }
}
exports.HttpError = HttpError;
function toMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n))
        return 0;
    return Math.round(n * 100) / 100;
}
function toCents(value) {
    return Math.round(Number(value || 0) * 100);
}
