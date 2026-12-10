export interface MigrationConnectionEnvironment {
  DATABASE_URL_UNPOOLED?: string | undefined;
  DATABASE_URL?: string | undefined;
}

/**
 * Select the direct endpoint for schema changes. A pooled Neon endpoint is
 * intentionally rejected because migration tools may require session state.
 * DATABASE_URL remains a supported fallback for local, non-pooled PostgreSQL.
 */
export function resolveMigrationConnectionString(environment: MigrationConnectionEnvironment): string {
  const connectionString = environment.DATABASE_URL_UNPOOLED ?? environment.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL_UNPOOLED (or DATABASE_URL for local Postgres) is required for migrations');
  }

  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error('Migration database connection string must be a valid PostgreSQL URL');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('Migration database connection string must use the postgres:// or postgresql:// scheme');
  }
  if (parsed.hostname.toLowerCase().includes('-pooler')) {
    throw new Error('Migrations require a direct Neon connection. Set DATABASE_URL_UNPOOLED to the non-pooled endpoint.');
  }

  return connectionString;
}
