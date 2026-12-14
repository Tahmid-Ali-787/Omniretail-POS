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
 * - Applies every db/migrations/*.sql file once, in filename order.
 * - Records each applied file in schema_migrations.
 * - Runs inside a transaction per file; a failure rolls that file back.
 */
async function runMigrations(pool, log = true) {
    const dir = path_1.default.join(__dirname, '../../../db/migrations');
    const files = fs_1.default.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename    TEXT PRIMARY KEY,
      applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
    const applied = [];
    for (const file of files) {
        const exists = await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [file]);
        if (exists.rows.length)
            continue;
        const sql = fs_1.default.readFileSync(path_1.default.join(dir, file), 'utf8');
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
