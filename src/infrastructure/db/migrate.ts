import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { env } from '../../config/env';

/**
 * Minimal, dependency-free migration runner.
 * - Applies every db/migrations/*.sql file once, in filename order.
 * - Records each applied file in schema_migrations.
 * - Runs inside a transaction per file; a failure rolls that file back.
 */
export async function runMigrations(pool: Pool, log = true): Promise<string[]> {
  const dir = path.join(__dirname, '../../../db/migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename    TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const applied: string[] = [];
  for (const file of files) {
    const exists = await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [file]);
    if (exists.rows.length) continue;

    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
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
