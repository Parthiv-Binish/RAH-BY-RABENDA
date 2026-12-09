import { z } from 'zod';
export const cartItemCreateSchema = z.strictObject({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(10) });
export const cartItemUpdateSchema = z.strictObject({ quantity: z.number().int().min(1).max(10) });
