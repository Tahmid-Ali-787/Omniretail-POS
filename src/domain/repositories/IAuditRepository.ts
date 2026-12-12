export interface AuditEntry {
  tenantId: string;
  userId: string;
  authorizingManagerId?: string;
  actionType: string;
  entityId?: string;
  payloadSnapshot: Record<string, unknown>;
}

/**
 * Append-Only Immutable Security Audit Repository (FR-EMP-03)
 */
export interface IAuditRepository {
  append(entry: AuditEntry): Promise<string>;
  findRecent(limit?: number): Promise<any[]>;
}
