import { Pool } from 'pg';
import { databaseEnvironment } from './environment.js';

export function createDatabasePool(): Pool | null {
  if (!databaseEnvironment.DATABASE_URL) return null;
  return new Pool({
    connectionString: databaseEnvironment.DATABASE_URL,
    // Keep the app pool conservative: Neon pooled URLs already use PgBouncer.
    max: 5,
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
    query_timeout: 12_000,
    keepAlive: true,
    application_name: 'rah-by-rabenda-api',
    ...(databaseEnvironment.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
  });
}
