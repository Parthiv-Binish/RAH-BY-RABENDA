import { Pool } from 'pg';
import { config } from '../../config.js';

export function createDatabasePool(): Pool | null {
  if (!config.DATABASE_URL) return null;
  return new Pool({
    connectionString: config.DATABASE_URL,
    // Keep the app pool conservative: Neon pooled URLs already use PgBouncer.
    max: 5,
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    query_timeout: 12_000,
    keepAlive: true,
    application_name: 'rah-by-rabenda-api',
    ...(config.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
  });
}
