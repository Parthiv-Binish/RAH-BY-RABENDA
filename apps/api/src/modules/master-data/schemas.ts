import { z } from 'zod';

export const departmentCreateSchema = z.strictObject({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z][A-Z0-9_]*$/, 'Use uppercase letters, numbers and underscores'),
  name: z.string().trim().min(2).max(100),
  sortOrder: z.number().int().min(0).max(100_000).default(0),
  reason: z.string().trim().min(10).max(500),
});
