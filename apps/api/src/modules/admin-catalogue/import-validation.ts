import { z } from 'zod';
import { createProductSchema } from './schemas.js';
import { mapCatalogCsv, parseCsv } from './csv.js';

type Group = {
  productCode: string;
  firstCsvRow: number;
  base: Record<string, unknown> | null;
  variants: Array<Record<string, unknown>>;
  errors: string[];
};
export type ValidatedImportProduct = {
  productCode: string;
  firstCsvRow: number;
  payload: Record<string, unknown>;
  product: z.infer<typeof createProductSchema> | null;
  errors: string[];
};

const optionalString = (value: string | undefined) => value && value.length > 0 ? value : undefined;
const numeric = (value: string | undefined) => value === undefined || value === '' ? undefined : Number(value);

export function validateCatalogCsv(source: string): ValidatedImportProduct[] {
  const rows = mapCatalogCsv(parseCsv(source));
  if (rows.length === 0) throw new Error('CSV has no product rows');
  if (rows.length > 1000) throw new Error('CSV exceeds the 1,000 row limit');

  const groups = new Map<string, Group>();
  for (const row of rows) {
    const data = row.data;
    const productCode = data.productCode ?? '';
    const key = productCode || `__INVALID_ROW_${row.rowNumber}`;
    const base: Record<string, unknown> = {
      productCode, slug: data.slug ?? '', name: data.name ?? '', categoryId: data.categoryId ?? '',
      ...(optionalString(data.description) ? { description: data.description } : {}),
      ...(optionalString(data.brandId) ? { brandId: data.brandId } : {}),
      ...(optionalString(data.taxCategoryId) ? { taxCategoryId: data.taxCategoryId } : {}),
      ...(optionalString(data.sourceStrategy) ? { sourceStrategy: data.sourceStrategy } : {}),
    };
    const variant: Record<string, unknown> = {
      sku: data.sku ?? '', priceMinor: numeric(data.priceMinor),
      ...(optionalString(data.barcode) ? { barcode: data.barcode } : {}),
      ...(optionalString(data.variantName) ? { variantName: data.variantName } : {}),
      ...(numeric(data.weightGrams) !== undefined ? { weightGrams: numeric(data.weightGrams) } : {}),
      ...(numeric(data.compareAtMinor) !== undefined ? { compareAtMinor: numeric(data.compareAtMinor) } : {}),
    };
    let group = groups.get(key);
    if (!group) {
      group = { productCode: productCode || key, firstCsvRow: row.rowNumber, base, variants: [], errors: [] };
      groups.set(key, group);
    } else if (JSON.stringify(group.base) !== JSON.stringify(base)) {
      group.errors.push(`Row ${row.rowNumber}: product-level fields differ from the first row for this product code`);
    }
    group.variants.push(variant);
  }

  const skuOwners = new Map<string, Group>();
  const slugOwners = new Map<string, Group>();
  for (const group of groups.values()) {
    for (const variant of group.variants) {
      const sku = typeof variant.sku === 'string' ? variant.sku : '';
      if (sku && skuOwners.has(sku)) {
        group.errors.push(`SKU ${sku} appears more than once in this file`);
        skuOwners.get(sku)?.errors.push(`SKU ${sku} appears more than once in this file`);
      } else if (sku) skuOwners.set(sku, group);
    }
    const slug = typeof group.base?.slug === 'string' ? group.base.slug : '';
    if (slug && slugOwners.has(slug)) {
      group.errors.push(`Slug ${slug} is assigned to more than one product code`);
      slugOwners.get(slug)?.errors.push(`Slug ${slug} is assigned to more than one product code`);
    } else if (slug) slugOwners.set(slug, group);
  }

  return [...groups.values()].map((group) => {
    const payload = { ...(group.base ?? {}), variants: group.variants };
    const parsed = createProductSchema.safeParse(payload);
    if (!parsed.success) {
      group.errors.push(...parsed.error.issues.map((issue) =>
        `${issue.path.length ? issue.path.join('.') : 'product'}: ${issue.message}`));
    }
    return {
      productCode: group.productCode,
      firstCsvRow: group.firstCsvRow,
      payload,
      product: parsed.success && group.errors.length === 0 ? parsed.data : null,
      errors: [...new Set(group.errors)],
    };
  });
}
