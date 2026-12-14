"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runMigrations = runMigrations;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const pg_1 = require("pg");
const env_1 = require("../../config/env");
/**
 * Minimal, dependency-free migration runner.
 * - On a fresh database (no schema_migrations table and no core tables), applies
 *   db/schema.sql as the baseline, then applies db/migrations/*.sql in order.
 * - On an existing database, applies only unapplied db/migrations/*.sql files.
 * - Records each applied migration file in schema_migrations.
 * - Runs inside a transaction per file; a failure rolls that file back.
 */
async function runMigrations(pool, log = true) {
    const migrationsDir = path_1.default.join(__dirname, '../../../db/migrations');
    const schemaFile = path_1.default.join(__dirname, '../../../db/schema.sql');
    const files = fs_1.default.existsSync(migrationsDir)
        ? fs_1.default.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
        : [];
    await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename    TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
    const appliedRows = await pool.query('SELECT filename FROM schema_migrations');
    const alreadyApplied = new Set(appliedRows.rows.map((r) => String(r.filename)));
    const freshMigrationsTable = alreadyApplied.size === 0;
    // Fresh hosted DBs (e.g. new Supabase project) have no base tables yet.
    // Apply the canonical base schema first, then reconcile/feature migrations.
    if (freshMigrationsTable && fs_1.default.existsSync(schemaFile)) {
        const core = await pool.query(`SELECT to_regclass('public.tenants') AS tenants, to_regclass('public.orders') AS orders`);
        const hasCoreTables = !!(core.rows[0]?.tenants && core.rows[0]?.orders);
        if (!hasCoreTables) {
            const schemaSql = fs_1.default.readFileSync(schemaFile, 'utf8');
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(schemaSql);
                await client.query('COMMIT');
                if (log)
                    console.log('[migrate] applied base schema (db/schema.sql)');
            }
            catch (err) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw new Error(`Base schema failed: ${err.message}`);
            }
            finally {
                client.release();
            }
        }
    }
    const applied = [];
    for (const file of files) {
        if (alreadyApplied.has(file))
            continue;
        const sql = fs_1.default.readFileSync(path_1.default.join(migrationsDir, file), 'utf8');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(sql);
            await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
            await client.query('COMMIT');
            applied.push(file);
            if (log)
                console.log(`[migrate] applied ${file}`);
        }
        catch (err) {
            await client.query('ROLLBACK').catch(() => undefined);
            throw new Error(`Migration ${file} failed: ${err.message}`);
        }
        finally {
            client.release();
        }
    }
    if (log)
        console.log(applied.length ? `[migrate] ${applied.length} migration(s) applied.` : '[migrate] database is up to date.');
    return applied;
}
if (require.main === module) {
    const pool = new pg_1.Pool({
        connectionString: env_1.env.databaseUrl,
        ssl: env_1.env.dbSsl ? { rejectUnauthorized: false } : undefined,
    });
    runMigrations(pool)
        .then(() => pool.end())
        .catch(async (err) => {
        console.error(err.message);
        await pool.end();
        process.exit(1);
    });
}
