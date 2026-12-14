"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UnitOfWork = void 0;
const pool_1 = require("./pool");
const PostgresProductRepository_1 = require("../repositories/PostgresProductRepository");
const PostgresOrderRepository_1 = require("../repositories/PostgresOrderRepository");
const PostgresAuditRepository_1 = require("../repositories/PostgresAuditRepository");
const PostgresBarcodeRepository_1 = require("../repositories/PostgresBarcodeRepository");
class UnitOfWork {
    client = null;
    tenantId = '';
    products;
    orders;
    audit;
    barcodes;
    async begin(tenantId) {
        if (!tenantId)
            throw new Error('A tenant context is required.');
        this.tenantId = tenantId;
        this.client = await pool_1.dbPool.connect();
        await this.client.query('BEGIN');
        await this.client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
        this.products = new PostgresProductRepository_1.PostgresProductRepository(this.client, tenantId);
        this.orders = new PostgresOrderRepository_1.PostgresOrderRepository(this.client, tenantId);
        this.audit = new PostgresAuditRepository_1.PostgresAuditRepository(this.client, tenantId);
        this.barcodes = new PostgresBarcodeRepository_1.PostgresBarcodeRepository(this.client, tenantId);
    }
    /** Escape hatch for module-specific SQL inside the same transaction. */
    sql(text, params = []) {
        if (!this.client)
            throw new Error('No active transaction.');
        return this.client.query(text, params);
    }
    get activeTenantId() {
        return this.tenantId;
    }
    async commit() {
        if (!this.client)
            throw new Error('No active transaction to commit.');
        try {
            await this.client.query('COMMIT');
        }
        finally {
            this.client.release();
            this.client = null;
        }
    }
    async rollback() {
        if (!this.client)
            return;
        try {
            await this.client.query('ROLLBACK');
        }
        finally {
            this.client.release();
            this.client = null;
        }
    }
    static async execute(tenantId, work) {
        const uow = new UnitOfWork();
        await uow.begin(tenantId);
        try {
            const result = await work(uow);
            await uow.commit();
            return result;
        }
        catch (err) {
            await uow.rollback();
            throw err;
        }
    }
}
exports.UnitOfWork = UnitOfWork;
