import { resolve } from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

export interface DatabaseEnvironment {
  NODE_ENV: string;
  DATABASE_URL?: string | undefined;
  DATABASE_URL_UNPOOLED?: string | undefined;
  DATABASE_SSL: boolean;
}

export function parseDatabaseEnvironment(source: NodeJS.ProcessEnv): DatabaseEnvironment {
  const value: DatabaseEnvironment = {
    NODE_ENV: source.NODE_ENV ?? 'development',
    DATABASE_URL: source.DATABASE_URL || undefined,
    DATABASE_URL_UNPOOLED: source.DATABASE_URL_UNPOOLED || undefined,
    DATABASE_SSL: source.DATABASE_SSL === 'true',
  };

  if (value.NODE_ENV === 'production') {
    if (!value.DATABASE_URL) throw new Error('A pooled DATABASE_URL is required in production');
    if (!value.DATABASE_URL_UNPOOLED) throw new Error('A direct DATABASE_URL_UNPOOLED is required for production migrations');
    if (!value.DATABASE_SSL) throw new Error('DATABASE_SSL=true is required for production PostgreSQL connections');
  }

  return value;
}

export const databaseEnvironment = parseDatabaseEnvironment(process.env);
