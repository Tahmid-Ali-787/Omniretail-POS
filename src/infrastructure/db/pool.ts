import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from '../../config/env';

export const dbPool = new Pool({
  connectionString: env.databaseUrl,
  max: Number(process.env.DB_POOL_MAX || 20),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  ssl: env.dbSsl ? { rejectUnauthorized: false } : undefined,
});

dbPool.on('error', (err) => {
  // Never log the connection string or credentials.
  console.error('[PostgreSQL Pool Error]', err.message);
});

export async function query<R extends QueryResultRow = any>(text: string, params: any[] = []): Promise<QueryResult<R>> {
  return dbPool.query<R>(text, params);
}

export async function platformQuery<R extends QueryResultRow = any>(text: string, params: any[] = []): Promise<QueryResult<R>> {
  // Platform/identity queries are intentionally not tenant-scoped, but they must
  // only be called from services that have already authorized a SUPER_ADMIN.
  return dbPool.query<R>(text, params);
}

/**
 * Runs a transaction with PostgreSQL tenant context set for RLS.
 * Every tenant-owned query in the callback must still explicitly filter by
 * tenant_id — RLS is defense-in-depth, not the only boundary.
 */
export async function withTenant<T>(tenantId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function withPlatformTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function assertUuid(value: unknown, label: string): string {
  if (!isUuid(value)) throw new HttpError(400, `${label} must be a valid UUID.`);
  return value;
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export function toMoney(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function toCents(value: unknown): number {
  return Math.round(Number(value || 0) * 100);
}
