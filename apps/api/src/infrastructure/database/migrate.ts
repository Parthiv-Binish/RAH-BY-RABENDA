import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { databaseEnvironment } from './environment.js';
import { Pool } from 'pg';
import { resolveMigrationConnectionString } from './connection.js';

const migrationUrl = resolveMigrationConnectionString({
  DATABASE_URL_UNPOOLED: databaseEnvironment.DATABASE_URL_UNPOOLED,
  DATABASE_URL: databaseEnvironment.DATABASE_URL,
});
const database = new Pool({
  connectionString: migrationUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
  application_name: 'rah-by-rabenda-migrations',
  ...(databaseEnvironment.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
});
const directory = resolve(process.cwd(), '../../db/migrations');
const checksum = (content: string) => createHash('sha256').update(content).digest('hex');

try {
  // Migration and seed processes share this setup lock so concurrent DDL/REVOKE
  // operations cannot race on PostgreSQL system-catalog tuples.
  const setupClient = await database.connect();
  try {
    await setupClient.query('BEGIN');
    await setupClient.query('SELECT pg_advisory_xact_lock(71420831, 0)');
    await setupClient.query('CREATE SCHEMA IF NOT EXISTS app_private');
    await setupClient.query(`CREATE TABLE IF NOT EXISTS app_private.schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    await setupClient.query('REVOKE ALL ON app_private.schema_migrations FROM PUBLIC');
    await setupClient.query('COMMIT');
  } catch (error) {
    await setupClient.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    setupClient.release();
  }
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(resolve(directory, name), 'utf8');
    const digest = checksum(sql);
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      // Serialize migration runners across deploys. The lock is transaction-scoped,
      // so it also works through PgBouncer transaction pooling.
      await client.query('SELECT pg_advisory_xact_lock(71420831, 1)');
      const existing = await client.query<{ checksum: string }>(
        'SELECT checksum FROM app_private.schema_migrations WHERE name = $1', [name],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== digest) throw new Error(`Applied migration was modified: ${name}`);
        await client.query('COMMIT');
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO app_private.schema_migrations (name, checksum) VALUES ($1, $2)', [name, digest]);
      await client.query('COMMIT');
      process.stdout.write(`Applied ${name}\\n`);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally { client.release(); }
  }
  process.stdout.write('Migrations complete\\n');
} finally { await database.end(); }
