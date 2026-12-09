import { z } from 'zod';
const environmentSchema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.string().default('info'),
  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_SSL: z.enum(['true','false']).default('false').transform((value) => value === 'true'),
  REDIS_URL: z.string().min(1).optional(),
});
export const config = environmentSchema.parse(process.env);
