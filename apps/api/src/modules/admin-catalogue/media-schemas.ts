import { z } from 'zod';

export const mediaUploadIntentSchema = z.strictObject({
  variantId: z.string().uuid().optional(),
  contentType: z.enum(['image/jpeg','image/png','image/webp','image/avif']),
  byteSize: z.number().int().positive().max(10 * 1024 * 1024),
  altText: z.string().trim().min(3).max(300),
  focalPoint: z.strictObject({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }).optional(),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});

export const mediaUpdateSchema = z.strictObject({
  altText: z.string().trim().min(3).max(300).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  focalPoint: z.strictObject({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one media field is required' });
