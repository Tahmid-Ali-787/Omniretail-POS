import { PoolClient } from 'pg';
import { AuditEntry, IAuditRepository } from '../../domain/repositories/IAuditRepository';

export class PostgresAuditRepository implements IAuditRepository {
  constructor(private client: PoolClient, private tenantId: string) {}

  async append(entry: AuditEntry): Promise<string> {
    const res = await this.client.query(
      `INSERT INTO audit_logs (tenant_id, user_id, authorizing_manager_id, action_type, entity_id, payload_snapshot_json)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        this.tenantId,
        entry.userId,
        entry.authorizingManagerId || null,
        entry.actionType,
        entry.entityId || null,
        JSON.stringify(entry.payloadSnapshot),
      ]
    );
    return res.rows[0].id;
  }

  async findRecent(limit = 50): Promise<any[]> {
    const res = await this.client.query(
      `SELECT id, user_id, authorizing_manager_id, action_type, entity_id, payload_snapshot_json, timestamp
       FROM audit_logs
       WHERE tenant_id=$1
       ORDER BY timestamp DESC
       LIMIT $2`,
      [this.tenantId, Math.min(Number(limit) || 50, 500)]
    );
    return res.rows;
  }
}
