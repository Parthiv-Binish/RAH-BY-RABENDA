import { describe, expect, it } from 'vitest';
import { environmentSchema } from './config.js';

const validProductionEnvironment = {
  NODE_ENV: 'production',
  WEB_BASE_URL: 'https://shop.example.test',
  DATABASE_URL: 'postgresql://app:secret@ep-example-pooler.ap-south-1.aws.neon.tech/rah?sslmode=require',
  DATABASE_SSL: 'true',
  REDIS_URL: 'rediss://cache.example.test:6379',
  OIDC_ISSUER_URL: 'https://identity.example.test',
  OIDC_JWKS_URL: 'https://identity.example.test/.well-known/jwks.json',
  OIDC_AUDIENCE: 'rah-api',
  CUSTOMER_OTP_HMAC_SECRET: 'a'.repeat(64),
};

describe('production environment requirements', () => {
  it('accepts production configuration with TLS, Neon, Redis and OIDC', () => {
    const result = environmentSchema.safeParse(validProductionEnvironment);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PAYMENTS_ENABLED).toBe(false);
      expect(result.data.DATABASE_SSL).toBe(true);
    }
  });

  it('rejects a missing shared Redis dependency', () => {
    const { REDIS_URL: _redis, ...environment } = validProductionEnvironment;
    const result = environmentSchema.safeParse(environment);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'REDIS_URL')).toBe(true);
    }
  });

  it('rejects incomplete staff OIDC configuration', () => {
    const { OIDC_JWKS_URL: _jwks, ...environment } = validProductionEnvironment;
    const result = environmentSchema.safeParse(environment);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'OIDC_ISSUER_URL')).toBe(true);
    }
  });

  it('rejects a missing production OTP HMAC secret', () => {
    const { CUSTOMER_OTP_HMAC_SECRET: _secret, ...environment } = validProductionEnvironment;
    const result = environmentSchema.safeParse(environment);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'CUSTOMER_OTP_HMAC_SECRET')).toBe(true);
    }
  });

  it('rejects non-TLS production database connections', () => {
    const result = environmentSchema.safeParse({ ...validProductionEnvironment, DATABASE_SSL: 'false' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path[0] === 'DATABASE_SSL')).toBe(true);
    }
  });
});
