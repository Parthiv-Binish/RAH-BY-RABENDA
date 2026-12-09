import { Pool } from 'pg';
import { config } from '../../config.js';

export function createDatabasePool(): Pool | null {
  if (!config.DATABASE_URL) return null;
  return new Pool({
    connectionString: config.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    query_timeout: 12_000,
    ...(config.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
  });
}
