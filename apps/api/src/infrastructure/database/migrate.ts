import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { config } from '../../config.js';
import { Pool } from 'pg';

const migrationUrl = config.DATABASE_URL_UNPOOLED ?? config.DATABASE_URL;
if (!migrationUrl) throw new Error('DATABASE_URL_UNPOOLED (or DATABASE_URL for local Postgres) is required for migrations');
const migrationHost = new URL(migrationUrl).hostname;
if (migrationHost.includes('-pooler')) {
  throw new Error('Migrations require a direct Neon connection. Set DATABASE_URL_UNPOOLED to the non-pooled endpoint.');
}
const database = new Pool({
  connectionString: migrationUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
  application_name: 'rah-by-rabenda-migrations',
  ...(config.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
});
const directory = resolve(process.cwd(), '../../db/migrations');
const checksum = (content: string) => createHash('sha256').update(content).digest('hex');

try {
  await database.query('CREATE SCHEMA IF NOT EXISTS app_private');
  await database.query(`CREATE TABLE IF NOT EXISTS app_private.schema_migrations (
    name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  await database.query('REVOKE ALL ON app_private.schema_migrations FROM PUBLIC');
  const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  for (const name of files) {
    const sql = await readFile(resolve(directory, name), 'utf8');
    const digest = checksum(sql);
    const existing = await database.query<{ checksum: string }>(
      'SELECT checksum FROM app_private.schema_migrations WHERE name = $1', [name],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].checksum !== digest) throw new Error(`Applied migration was modified: ${name}`);
      continue;
    }
    const client = await database.connect();
    try {
      await client.query('BEGIN');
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
