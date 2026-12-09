import { Buffer } from 'node:buffer';
import { z } from 'zod';

const cursorSchema = z.strictObject({ createdAt: z.iso.datetime(), id: z.string().uuid() });
export function encodeOrderCursor(value: { createdAt: Date | string; id: string }): string {
  return Buffer.from(JSON.stringify({ createdAt: new Date(value.createdAt).toISOString(), id: value.id })).toString('base64url');
}
export function decodeOrderCursor(cursor: string | undefined): { createdAt: string; id: string } | null {
  if (!cursor) return null;
  try {
    const parsed = cursorSchema.safeParse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}
