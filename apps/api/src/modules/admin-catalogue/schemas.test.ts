import { describe, expect, it } from 'vitest';
import { createProductSchema, productVariantInputSchema } from './schemas.js';
const categoryId = '00000000-0000-4000-8000-000000000001';
describe('admin catalogue schemas', () => {
  it('accepts valid product with SKU variants and INR minor-unit prices', () => { expect(createProductSchema.safeParse({ productCode: 'RAH-TEE-001', slug: 'everyday-tee', name: 'Everyday Tee', categoryId, variants: [{ sku: 'RAH-TEE-001-BLK-M', variantName: 'Black / M', priceMinor: 129900, compareAtMinor: 149900 }] }).success).toBe(true); });
  it('rejects malformed SKU, invalid slug and extra client fields', () => { expect(productVariantInputSchema.safeParse({ sku: 'bad sku', priceMinor: 100 }).success).toBe(false); expect(createProductSchema.safeParse({ productCode: 'P1', slug: 'Bad Slug', name: 'Product', categoryId, variants: [{ sku: 'P1-A', priceMinor: 100 }] }).success).toBe(false); expect(createProductSchema.safeParse({ productCode: 'P1', slug: 'good-slug', name: 'Product', categoryId, variants: [{ sku: 'P1-A', priceMinor: 100 }], status: 'ACTIVE' }).success).toBe(false); });
  it('rejects compare-at price below selling price', () => { expect(productVariantInputSchema.safeParse({ sku: 'P1-A', priceMinor: 1000, compareAtMinor: 900 }).success).toBe(false); });
});
