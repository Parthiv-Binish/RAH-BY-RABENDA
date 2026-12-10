import { describe, expect, it } from 'vitest';
import { parseDatabaseEnvironment } from './environment.js';

describe('database maintenance environment', () => {
  it('loads production Neon connection settings without requiring API runtime providers', () => {
    expect(parseDatabaseEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:secret@ep-example-pooler.ap-southeast-1.aws.neon.tech/app',
      DATABASE_URL_UNPOOLED: 'postgresql://app:secret@ep-example.ap-southeast-1.aws.neon.tech/app',
      DATABASE_SSL: 'true',
    })).toMatchObject({
      NODE_ENV: 'production',
      DATABASE_SSL: true,
    });
  });

  it('requires pooled and direct URLs plus verified TLS in production', () => {
    expect(() => parseDatabaseEnvironment({ NODE_ENV: 'production' })).toThrow('DATABASE_URL');
    expect(() => parseDatabaseEnvironment({
      NODE_ENV: 'production', DATABASE_URL: 'postgresql://app:secret@host/app',
    })).toThrow('DATABASE_URL_UNPOOLED');
    expect(() => parseDatabaseEnvironment({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:secret@host/app',
      DATABASE_URL_UNPOOLED: 'postgresql://app:secret@host/app',
      DATABASE_SSL: 'false',
    })).toThrow('DATABASE_SSL=true');
  });

  it('allows local development to omit remote database credentials', () => {
    expect(parseDatabaseEnvironment({ NODE_ENV: 'development' })).toMatchObject({
      NODE_ENV: 'development',
      DATABASE_SSL: false,
    });
  });
});
