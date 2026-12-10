import { describe, expect, it } from 'vitest';
import { resolveMigrationConnectionString } from './connection.js';

describe('migration database connection selection', () => {
  it('prefers the direct Neon URL when both endpoints are configured', () => {
    const direct = 'postgresql://migrator:secret@ep-example.ap-south-1.aws.neon.tech/rah';
    const pooled = 'postgresql://app:secret@ep-example-pooler.ap-south-1.aws.neon.tech/rah';
    expect(resolveMigrationConnectionString({
      DATABASE_URL_UNPOOLED: direct,
      DATABASE_URL: pooled,
    })).toBe(direct);
  });

  it('allows a local non-pooled PostgreSQL URL as a fallback', () => {
    const local = 'postgresql://postgres:postgres@localhost:5432/rah_test';
    expect(resolveMigrationConnectionString({ DATABASE_URL: local })).toBe(local);
  });

  it('rejects a pooled Neon URL when it is the only configured endpoint', () => {
    expect(() => resolveMigrationConnectionString({
      DATABASE_URL: 'postgresql://app:secret@ep-example-pooler.ap-south-1.aws.neon.tech/rah',
    })).toThrow(/direct Neon connection/);
  });

  it('rejects missing and malformed connection strings', () => {
    expect(() => resolveMigrationConnectionString({})).toThrow(/required for migrations/);
    expect(() => resolveMigrationConnectionString({ DATABASE_URL: 'not-a-url' })).toThrow(/valid PostgreSQL URL/);
    expect(() => resolveMigrationConnectionString({ DATABASE_URL: 'https://example.test/db' })).toThrow(/postgres/);
  });
});
