import { z } from 'zod';
const cursorSchema = z.object({ createdAt: z.string().datetime(), id: z.string().uuid() });
export type ProductCursor = z.infer<typeof cursorSchema>;
export function encodeProductCursor(cursor: ProductCursor): string { return Buffer.from(JSON.stringify(cursor)).toString('base64url'); }
export function decodeProductCursor(value: string): ProductCursor | null {
  try { const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')); const result = cursorSchema.safeParse(parsed); return result.success ? result.data : null; }
  catch { return null; }
}
