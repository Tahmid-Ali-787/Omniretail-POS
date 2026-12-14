"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditService = void 0;
const pool_1 = require("../infrastructure/db/pool");
class AuditService {
    static async record(input, client) {
        const sql = `INSERT INTO audit_logs
      (tenant_id, user_id, authorizing_manager_id, action_type, entity_id, payload_snapshot_json,
       actor_email, ip_address, user_agent, context)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`;
        const params = [
            input.tenantId || null,
            input.userId || null,
            input.managerId || null,
            input.actionType,
            (0, pool_1.isUuid)(input.entityId) ? input.entityId : null,
            JSON.stringify({ ...(input.payload || {}), ...(input.entityId && !(0, pool_1.isUuid)(input.entityId) ? { entityRef: input.entityId } : {}) }),
            input.actorEmail || null,
            input.ipAddress || null,
            input.userAgent || null,
            input.context || null,
        ];
        if (client)
            await client.query(sql, params);
        else
            await (0, pool_1.query)(sql, params);
    }
    static async recordTenant(tenantId, input) {
        await AuditService.record({ ...input, tenantId });
    }
    static async recordPlatform(input) {
        await AuditService.record({ ...input, tenantId: null, context: 'PLATFORM' });
    }
    static async listTenant(tenantId, limit = 100, offset = 0) {
        const r = await (0, pool_1.query)(`SELECT id, user_id, authorizing_manager_id, action_type, entity_id,
              payload_snapshot_json, timestamp, actor_email, context
       FROM audit_logs WHERE tenant_id=$1 ORDER BY timestamp DESC LIMIT $2 OFFSET $3`, [tenantId, Math.min(Number(limit) || 100, 500), Number(offset) || 0]);
        return r.rows;
    }
    static async listPlatform(filters = {}) {
        const conditions = [];
        const params = [];
        let i = 1;
        if (filters.action) {
            conditions.push(`action_type ILIKE $${i++}`);
            params.push(`%${filters.action}%`);
        }
        if (filters.tenantId) {
            conditions.push(`tenant_id = $${i++}`);
            params.push(filters.tenantId);
        }
        const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
        const limit = Math.min(Number(filters.limit) || 100, 500);
        const offset = Number(filters.offset) || 0;
        const r = await (0, pool_1.platformQuery)(`SELECT a.id, a.tenant_id, t.name AS tenant_name, a.user_id, a.action_type, a.entity_id,
              a.payload_snapshot_json, a.timestamp, a.actor_email, a.ip_address, a.context
       FROM audit_logs a LEFT JOIN tenants t ON t.id=a.tenant_id
       ${where}
       ORDER BY a.timestamp DESC LIMIT $${i++} OFFSET $${i++}`, [...params, limit, offset]);
        return r.rows;
    }
}
exports.AuditService = AuditService;
