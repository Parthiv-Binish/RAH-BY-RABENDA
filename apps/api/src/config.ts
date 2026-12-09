import { z } from 'zod';
const environmentSchema = z.object({ NODE_ENV: z.enum(['development','test','production']).default('development'), PORT: z.coerce.number().int().min(1).max(65535).default(4000), HOST: z.string().default('0.0.0.0'), WEB_BASE_URL: z.string().url().default('http://localhost:3000') });
export const config = environmentSchema.parse(process.env);
