import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { env } from '../../config/env';

/**
 * Minimal, dependency-free migration runner.
 * - On a fresh database (no schema_migrations table and no core tables), applies
 *   db/schema.sql as the baseline, then applies db/migrations/*.sql in order.
 * - On an existing database, applies only unapplied db/migrations/*.sql files.
 * - Records each applied migration file in schema_migrations.
 * - Runs inside a transaction per file; a failure rolls that file back.
 */
export async function runMigrations(pool: Pool, log = true): Promise<string[]> {
  const migrationsDir = path.join(__dirname, '../../../db/migrations');
  const schemaFile = path.join(__dirname, '../../../db/schema.sql');
  const files = fs.existsSync(migrationsDir)
    ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    : [];

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename    TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRows = await pool.query('SELECT filename FROM schema_migrations');
  const alreadyApplied = new Set(appliedRows.rows.map((r: any) => String(r.filename)));
  const freshMigrationsTable = alreadyApplied.size === 0;

  // Fresh hosted DBs (e.g. new Supabase project) have no base tables yet.
  // Apply the canonical base schema first, then reconcile/feature migrations.
  if (freshMigrationsTable && fs.existsSync(schemaFile)) {
    const core = await pool.query(`SELECT to_regclass('public.tenants') AS tenants, to_regclass('public.orders') AS orders`);
    const hasCoreTables = !!(core.rows[0]?.tenants && core.rows[0]?.orders);
    if (!hasCoreTables) {
      const schemaSql = fs.readFileSync(schemaFile, 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(schemaSql);
        await client.query('COMMIT');
        if (log) console.log('[migrate] applied base schema (db/schema.sql)');
      } catch (err: any) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw new Error(`Base schema failed: ${err.message}`);
      } finally {
        client.release();
      }
    }
  }

  const applied: string[] = [];
  for (const file of files) {
    if (alreadyApplied.has(file)) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      applied.push(file);
      if (log) console.log(`[migrate] applied ${file}`);
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${err.message}`);
    } finally {
      client.release();
    }
  }
  if (log) console.log(applied.length ? `[migrate] ${applied.length} migration(s) applied.` : '[migrate] database is up to date.');
  return applied;
}

if (require.main === module) {
  const pool = new Pool({
    connectionString: env.databaseUrl,
    ssl: env.dbSsl ? { rejectUnauthorized: false } : undefined,
  });
  runMigrations(pool)
    .then(() => pool.end())
    .catch(async (err) => {
      console.error(err.message);
      await pool.end();
      process.exit(1);
    });
}
