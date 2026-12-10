import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const optionalEnvString = z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional());
const optionalEnvUrl = z.preprocess((value) => value === '' ? undefined : value, z.string().url().optional());

export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
  // Neon DATABASE_URL is the pooled endpoint for application traffic.
  DATABASE_URL: optionalEnvString,
  // Direct/unpooled endpoint is reserved for schema migrations and maintenance.
  DATABASE_URL_UNPOOLED: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  DATABASE_SSL: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
  REDIS_URL: optionalEnvUrl,
  NOTIFICATION_SERVICE_URL: optionalEnvUrl,
  NOTIFICATION_SERVICE_TOKEN: optionalEnvString,
  CUSTOMER_OTP_HMAC_SECRET: optionalEnvString,
  PAYMENTS_ENABLED: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
  MANUAL_SHIPPING_FEE_MINOR: z.preprocess((value) => value === '' ? undefined : value, z.coerce.number().int().min(0).max(100_000_000).optional()),
  MANUAL_SHIPPING_SERVICE_CODE: z.string().min(1).max(40).default('MANUAL_STANDARD'),
  OIDC_ISSUER_URL: optionalEnvUrl,
  OIDC_JWKS_URL: optionalEnvUrl,
  OIDC_AUDIENCE: optionalEnvString,
  RAZORPAY_WEBHOOK_SECRET: optionalEnvString,
  RAZORPAY_KEY_ID: optionalEnvString,
  RAZORPAY_KEY_SECRET: optionalEnvString,
  MEDIA_S3_ENDPOINT: optionalEnvUrl,
  MEDIA_S3_REGION: z.string().min(1).default('ap-south-1'),
  MEDIA_S3_BUCKET: optionalEnvString,
  MEDIA_S3_ACCESS_KEY_ID: optionalEnvString,
  MEDIA_S3_SECRET_ACCESS_KEY: optionalEnvString,
  MEDIA_PUBLIC_BASE_URL: optionalEnvUrl,
  MEDIA_UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  MEDIA_SIGNED_GET_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(3600),
}).superRefine((value, context) => {
  const oidcValues = [value.OIDC_ISSUER_URL, value.OIDC_JWKS_URL, value.OIDC_AUDIENCE];
  if (oidcValues.some(Boolean) && !oidcValues.every(Boolean)) {
    context.addIssue({ code: 'custom', path: ['OIDC_ISSUER_URL'], message: 'Issuer, JWKS URL and audience must be configured together' });
  }
  if (Boolean(value.NOTIFICATION_SERVICE_URL) !== Boolean(value.NOTIFICATION_SERVICE_TOKEN)) {
    context.addIssue({ code: 'custom', path: ['NOTIFICATION_SERVICE_URL'], message: 'Notification service URL and token must be configured together' });
  }
  if (value.NOTIFICATION_SERVICE_URL && (value.NOTIFICATION_SERVICE_TOKEN?.length ?? 0) < 32) {
    context.addIssue({ code: 'custom', path: ['NOTIFICATION_SERVICE_TOKEN'], message: 'Notification service token must contain at least 32 characters' });
  }
  if (value.NODE_ENV === 'production' && (!value.CUSTOMER_OTP_HMAC_SECRET || value.CUSTOMER_OTP_HMAC_SECRET.length < 32)) {
    context.addIssue({ code: 'custom', path: ['CUSTOMER_OTP_HMAC_SECRET'], message: 'A 32-character OTP HMAC secret is required in production' });
  }
  if (value.PAYMENTS_ENABLED && (!value.RAZORPAY_KEY_ID || !value.RAZORPAY_KEY_SECRET || !value.RAZORPAY_WEBHOOK_SECRET)) {
    context.addIssue({ code: 'custom', path: ['PAYMENTS_ENABLED'], message: 'Payment activation requires Razorpay key ID, key secret and webhook secret' });
  }
  if (!value.PAYMENTS_ENABLED && (value.RAZORPAY_KEY_ID || value.RAZORPAY_KEY_SECRET || value.RAZORPAY_WEBHOOK_SECRET)) {
    context.addIssue({ code: 'custom', path: ['PAYMENTS_ENABLED'], message: 'Remove dormant Razorpay credentials or explicitly enable payment routes' });
  }
  if (Boolean(value.RAZORPAY_KEY_ID) !== Boolean(value.RAZORPAY_KEY_SECRET)) {
    context.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'Razorpay key ID and key secret must be configured together' });
  }
  const mediaValues = [value.MEDIA_S3_BUCKET, value.MEDIA_S3_ACCESS_KEY_ID, value.MEDIA_S3_SECRET_ACCESS_KEY];
  if (mediaValues.some(Boolean) && !mediaValues.every(Boolean)) {
    context.addIssue({ code: 'custom', path: ['MEDIA_S3_BUCKET'], message: 'Bucket, access key ID and secret access key must be configured together' });
  }
  if (value.NODE_ENV === 'production' && value.MEDIA_PUBLIC_BASE_URL && !value.MEDIA_PUBLIC_BASE_URL.startsWith('https://')) {
    context.addIssue({ code: 'custom', path: ['MEDIA_PUBLIC_BASE_URL'], message: 'Public media base URL must use HTTPS in production' });
  }
  if (value.NODE_ENV === 'production' && !value.REDIS_URL) {
    context.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'A shared Redis-compatible queue/cache is required for production readiness' });
  }
  if (value.NODE_ENV === 'production' && !oidcValues.every(Boolean)) {
    context.addIssue({ code: 'custom', path: ['OIDC_ISSUER_URL'], message: 'Production staff access requires issuer, JWKS URL and audience configuration' });
  }
  if (value.NODE_ENV === 'production' && !value.DATABASE_URL) {
    context.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'A Neon pooled DATABASE_URL is required in production' });
  }
  if (value.NODE_ENV === 'production' && value.DATABASE_URL && !value.DATABASE_SSL) {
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
