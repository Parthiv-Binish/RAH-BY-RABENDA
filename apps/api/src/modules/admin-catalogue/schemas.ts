import { z } from 'zod';
export const productVariantInputSchema = z.strictObject({ sku: z.string().trim().min(2).max(64).regex(/^[A-Z0-9_-]+$/), barcode: z.string().trim().min(4).max(64).optional(), variantName: z.string().trim().min(1).max(120).optional(), weightGrams: z.number().int().positive().max(50000).optional(), priceMinor: z.number().int().positive().safe(), compareAtMinor: z.number().int().positive().safe().optional() }).superRefine((value, context) => { if (value.compareAtMinor !== undefined && value.compareAtMinor < value.priceMinor) context.addIssue({ code: 'custom', path: ['compareAtMinor'], message: 'Compare-at price must be at least the selling price' }); });
export const createProductSchema = z.strictObject({ productCode: z.string().trim().min(2).max(40).regex(/^[A-Z0-9_-]+$/), slug: z.string().trim().min(2).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), name: z.string().trim().min(2).max(240), description: z.string().trim().max(12000).optional(), brandId: z.string().uuid().nullable().optional(), taxCategoryId: z.string().uuid().nullable().optional(), categoryId: z.string().uuid(), sourceStrategy: z.enum(['OWN_PRODUCTION','SUPPLIER_PURCHASE','MIXED']).default('SUPPLIER_PURCHASE'), seoTitle: z.string().trim().max(240).optional(), seoDescription: z.string().trim().max(500).optional(), variants: z.array(productVariantInputSchema).min(1).max(50) });
export const productListQuerySchema = z.strictObject({ page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25), status: z.enum(['DRAFT','IN_REVIEW','ACTIVE','ARCHIVED']).optional() });
export const updateProductSchema = z.strictObject({
  name: z.string().trim().min(2).max(240).optional(),
  description: z.string().trim().max(12000).nullable().optional(),
  brandId: z.string().uuid().nullable().optional(),
  taxCategoryId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().optional(),
  sourceStrategy: z.enum(['OWN_PRODUCTION','SUPPLIER_PURCHASE','MIXED']).optional(),
  seoTitle: z.string().trim().max(240).nullable().optional(),
  seoDescription: z.string().trim().max(500).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one product field is required' });

export const updatePriceSchema = z.strictObject({
  priceMinor: z.number().int().positive().safe(),
  compareAtMinor: z.number().int().positive().safe().nullable().optional(),
}).superRefine((value, context) => {
  if (value.compareAtMinor !== undefined && value.compareAtMinor !== null && value.compareAtMinor < value.priceMinor) {
    context.addIssue({ code: 'custom', path: ['compareAtMinor'], message: 'Compare-at price must be at least the selling price' });
  }
});

export const attributeDefinitionSchema = z.strictObject({
  code: z.string().trim().min(2).max(64).regex(/^[A-Z][A-Z0-9_]+$/),
  label: z.string().trim().min(2).max(120),
  dataType: z.enum(['TEXT','NUMBER','BOOLEAN','DATE','ENUM']),
  appliesTo: z.enum(['PRODUCT','VARIANT']),
  filterable: z.boolean().default(false),
  variantDefining: z.boolean().default(false),
  required: z.boolean().default(false),
  values: z.array(z.strictObject({
    code: z.string().trim().min(1).max(64).regex(/^[A-Z0-9_-]+$/),
    label: z.string().trim().min(1).max(120),
  })).max(100).default([]),
}).superRefine((value, context) => {
  if (value.variantDefining && value.appliesTo !== 'VARIANT') {
    context.addIssue({ code: 'custom', path: ['variantDefining'], message: 'Variant-defining attributes must apply to variants' });
  }
  if (value.dataType === 'ENUM' && value.values.length === 0) {
    context.addIssue({ code: 'custom', path: ['values'], message: 'Enum attributes need at least one value' });
  }
  if (value.dataType !== 'ENUM' && value.values.length > 0) {
    context.addIssue({ code: 'custom', path: ['values'], message: 'Only enum attributes can define values' });
  }
  if (new Set(value.values.map((item) => item.code)).size !== value.values.length) {
    context.addIssue({ code: 'custom', path: ['values'], message: 'Enum value codes must be unique' });
  }
});

export const attributeListQuerySchema = z.strictObject({
  appliesTo: z.enum(['PRODUCT','VARIANT']).optional(),
});

export const attributeAssignmentsSchema = z.array(z.strictObject({
  attributeId: z.string().uuid(),
  value: z.union([z.string().max(2000), z.number().finite(), z.boolean()]),
})).max(100).refine((items) => new Set(items.map((item) => item.attributeId)).size === items.length, {
  message: 'Each attribute can be assigned only once',
});

export const updateVariantSchema = z.strictObject({
  barcode: z.string().trim().min(4).max(64).nullable().optional(),
  variantName: z.string().trim().min(1).max(120).nullable().optional(),
  weightGrams: z.number().int().positive().max(50000).nullable().optional(),
  dimensions: z.strictObject({
    lengthMm: z.number().int().positive().max(5000),
    widthMm: z.number().int().positive().max(5000),
    heightMm: z.number().int().positive().max(5000),
  }).nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one variant field is required' });

export const catalogueImportPreviewSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(180),
  csv: z.string().min(1).max(800000),
});

export const categoryCreateSchema = z.strictObject({
  code: z.string().trim().min(2).max(64).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  parentId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).default(0),
});
export const categoryUpdateSchema = z.strictObject({
  code: z.string().trim().min(2).max(64).regex(/^[A-Z0-9_-]+$/).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  parentId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'At least one category field is required' });
