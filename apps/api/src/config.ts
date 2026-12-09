import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
  REDIS_URL: z.string().url().optional(),
  OIDC_ISSUER_URL: z.string().url().optional(),
  OIDC_JWKS_URL: z.string().url().optional(),
  OIDC_AUDIENCE: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
}).superRefine((value, context) => {
  const oidcValues = [value.OIDC_ISSUER_URL, value.OIDC_JWKS_URL, value.OIDC_AUDIENCE];
  if (oidcValues.some(Boolean) && !oidcValues.every(Boolean)) {
    context.addIssue({ code: 'custom', path: ['OIDC_ISSUER_URL'], message: 'Issuer, JWKS URL and audience must be configured together' });
  }
  if (Boolean(value.RAZORPAY_KEY_ID) !== Boolean(value.RAZORPAY_KEY_SECRET)) {\n    context.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'Razorpay key ID and key secret must be configured together' });\n  }\n  if (value.NODE_ENV === 'production' && value.DATABASE_URL && !value.DATABASE_SSL) {
    context.addIssue({ code: 'custom', path: ['DATABASE_SSL'], message: 'Database TLS is required in production' });
  }
  if (value.NODE_ENV === 'production' && !value.WEB_BASE_URL.startsWith('https://')) {
    context.addIssue({ code: 'custom', path: ['WEB_BASE_URL'], message: 'The public storefront origin must use HTTPS in production' });
  }
  if (value.NODE_ENV === 'production' && value.OIDC_ISSUER_URL && !value.OIDC_ISSUER_URL.startsWith('https://')) {
    context.addIssue({ code: 'custom', path: ['OIDC_ISSUER_URL'], message: 'OIDC issuer must use HTTPS in production' });
  }
});
export const config = environmentSchema.parse(process.env);
