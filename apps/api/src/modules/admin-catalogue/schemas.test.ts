import { describe, expect, it } from 'vitest';
import { createProductSchema, productVariantInputSchema, updatePriceSchema, updateProductSchema, attributeDefinitionSchema, attributeAssignmentsSchema, updateVariantSchema, categoryCreateSchema, categoryUpdateSchema } from './schemas.js';
const categoryId = '00000000-0000-4000-8000-000000000001';
describe('admin catalogue schemas', () => {
  it('accepts valid product with SKU variants and INR minor-unit prices', () => { expect(createProductSchema.safeParse({ productCode: 'RAH-TEE-001', slug: 'everyday-tee', name: 'Everyday Tee', categoryId, variants: [{ sku: 'RAH-TEE-001-BLK-M', variantName: 'Black / M', priceMinor: 129900, compareAtMinor: 149900 }] }).success).toBe(true); });
  it('accepts positive shipping weights and rejects invalid weights', () => {
    expect(productVariantInputSchema.safeParse({ sku: 'RAH-SKU-01', priceMinor: 10000, weightGrams: 250 }).success).toBe(true);
    expect(productVariantInputSchema.safeParse({ sku: 'RAH-SKU-01', priceMinor: 10000, weightGrams: 0 }).success).toBe(false);
  });
  it('validates product edits and explicit field clearing', () => {
    expect(updateProductSchema.safeParse({}).success).toBe(false);
    expect(updateProductSchema.safeParse({ description: null, brandId: null }).success).toBe(true);
  });
  it('validates effective-dated price changes', () => {
    expect(updatePriceSchema.safeParse({ priceMinor: 10000, compareAtMinor: 9000 }).success).toBe(false);
    expect(updatePriceSchema.safeParse({ priceMinor: 10000, compareAtMinor: 12000 }).success).toBe(true);
  });
  it('validates enum definitions and variant-defining attributes', () => {
    expect(attributeDefinitionSchema.safeParse({ code: 'SIZE', label: 'Size', dataType: 'ENUM', appliesTo: 'VARIANT', values: [{ code: 'M', label: 'Medium' }] }).success).toBe(true);
    expect(attributeDefinitionSchema.safeParse({ code: 'SIZE', label: 'Size', dataType: 'ENUM', appliesTo: 'VARIANT' }).success).toBe(false);
    expect(attributeDefinitionSchema.safeParse({ code: 'FABRIC', label: 'Fabric', dataType: 'TEXT', appliesTo: 'PRODUCT', variantDefining: true }).success).toBe(false);
  });
  it('rejects duplicate attribute assignments and accepts typed values', () => {
    const id = '00000000-0000-4000-8000-000000000001';
    expect(attributeAssignmentsSchema.safeParse([{ attributeId: id, value: 'Cotton' }]).success).toBe(true);
    expect(attributeAssignmentsSchema.safeParse([{ attributeId: id, value: 'Cotton' }, { attributeId: id, value: 'Linen' }]).success).toBe(false);
  });
  it('validates variant metadata and dimensions', () => {
    expect(updateVariantSchema.safeParse({ weightGrams: 250, dimensions: { lengthMm: 300, widthMm: 200, heightMm: 20 } }).success).toBe(true);
    expect(updateVariantSchema.safeParse({ dimensions: { lengthMm: 0, widthMm: 200, heightMm: 20 } }).success).toBe(false);
    expect(updateVariantSchema.safeParse({}).success).toBe(false);
  });
  it('rejects malformed SKU, invalid slug and extra client fields', () => { expect(productVariantInputSchema.safeParse({ sku: 'bad sku', priceMinor: 100 }).success).toBe(false); expect(createProductSchema.safeParse({ productCode: 'P1', slug: 'Bad Slug', name: 'Product', categoryId, variants: [{ sku: 'P1-A', priceMinor: 100 }] }).success).toBe(false); expect(createProductSchema.safeParse({ productCode: 'P1', slug: 'good-slug', name: 'Product', categoryId, variants: [{ sku: 'P1-A', priceMinor: 100 }], status: 'ACTIVE' }).success).toBe(false); });
  it('validates category codes, slugs, hierarchy references and partial updates', () => {
    expect(categoryCreateSchema.safeParse({ code: 'WOMENS_TOPS', name: 'Womens Tops', slug: 'womens-tops' }).success).toBe(true);
    expect(categoryCreateSchema.safeParse({ code: 'bad code', name: 'Bad', slug: 'Bad Slug' }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({ active: false }).success).toBe(true);
    expect(categoryUpdateSchema.safeParse({}).success).toBe(false);
  });
  it('rejects compare-at price below selling price', () => { expect(productVariantInputSchema.safeParse({ sku: 'P1-A', priceMinor: 1000, compareAtMinor: 900 }).success).toBe(false); });
});
