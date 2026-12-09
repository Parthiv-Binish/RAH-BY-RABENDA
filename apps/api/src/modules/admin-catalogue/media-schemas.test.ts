import { describe, expect, it } from 'vitest';
import { mediaUploadIntentSchema } from './media-schemas.js';

describe('product media upload intent schema', () => {
  it('accepts supported image uploads with safe metadata', () => {
    expect(mediaUploadIntentSchema.safeParse({
      contentType: 'image/webp', byteSize: 250000, altText: 'Front view of cotton shirt',
      focalPoint: { x: 0.5, y: 0.4 }, sortOrder: 2,
    }).success).toBe(true);
  });

  it('rejects unsupported MIME types and oversized images', () => {
    expect(mediaUploadIntentSchema.safeParse({
      contentType: 'image/svg+xml', byteSize: 1000, altText: 'Product image',
    }).success).toBe(false);
    expect(mediaUploadIntentSchema.safeParse({
      contentType: 'image/jpeg', byteSize: 10 * 1024 * 1024 + 1, altText: 'Product image',
    }).success).toBe(false);
  });

  it('requires useful alt text and focal points within the image bounds', () => {
    expect(mediaUploadIntentSchema.safeParse({
      contentType: 'image/jpeg', byteSize: 1000, altText: 'x',
    }).success).toBe(false);
    expect(mediaUploadIntentSchema.safeParse({
      contentType: 'image/jpeg', byteSize: 1000, altText: 'Product front', focalPoint: { x: 1.1, y: 0.5 },
    }).success).toBe(false);
  });
});
