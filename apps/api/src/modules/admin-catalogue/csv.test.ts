import { describe, expect, it } from 'vitest';
import { mapCatalogCsv, parseCsv } from './csv.js';
import { validateCatalogCsv } from './import-validation.js';

describe('catalogue CSV parser', () => {
  it('handles quoted commas, escaped quotes, CRLF and physical row numbers', () => {
    const parsed = parseCsv('name,description,sku\r\nTee,"Soft, \"\"premium\"\" cotton",TEE-1\r\n');
    expect(parsed.headers).toEqual(['name','description','sku']);
    expect(parsed.records[0]).toEqual({ rowNumber: 2, values: ['Tee','Soft, "premium" cotton','TEE-1'] });
  });

  it('rejects malformed quoting, inconsistent columns and duplicate headers', () => {
    expect(() => parseCsv('sku,name\nA,"unfinished')).toThrow('unterminated');
    expect(() => parseCsv('sku,name\nA')).toThrow('expected 2');
    expect(() => parseCsv('SKU,sku\nA,B')).toThrow('duplicate');
  });

  it('maps normalized supported column headers and rejects unknown columns', () => {
    const parsed = parseCsv('product_code,slug,name,category_id,sku,price_minor\nP1,tee,Tee,00000000-0000-4000-8000-000000000001,P1-A,1000');
    expect(mapCatalogCsv(parsed)[0]?.data.productCode).toBe('P1');
    expect(() => mapCatalogCsv(parseCsv('productCode,slug,name,categoryId,sku,priceMinor,unknown\nP1,tee,Tee,x,P1-A,1000,x'))).toThrow('unsupported');
  });
});

describe('catalogue CSV validation', () => {
  const categoryId = '00000000-0000-4000-8000-000000000001';
  it('groups rows with the same product code into variants', () => {
    const csv = [
      'productCode,slug,name,categoryId,sku,priceMinor,weightGrams',
      `P1,tee,Tee,${categoryId},P1-S,1000,200`,
      `P1,tee,Tee,${categoryId},P1-M,1200,250`,
    ].join('\n');
    const [product] = validateCatalogCsv(csv);
    expect(product?.product?.variants).toHaveLength(2);
    expect(product?.errors).toEqual([]);
  });

  it('rejects conflicting product data and duplicate SKUs', () => {
    const csv = [
      'productCode,slug,name,categoryId,sku,priceMinor',
      `P1,tee,Tee,${categoryId},DUP-SKU,1000`,
      `P1,tee,Other Tee,${categoryId},DUP-SKU,1200`,
    ].join('\n');
    const [product] = validateCatalogCsv(csv);
    expect(product?.product).toBeNull();
    expect(product?.errors.some((error) => error.includes('product-level fields differ'))).toBe(true);
    expect(product?.errors.some((error) => error.includes('SKU DUP-SKU'))).toBe(true);
  });

  it('rejects invalid numeric fields and missing required columns', () => {
    const csv = [
      'productCode,slug,name,categoryId,sku,priceMinor',
      `P1,tee,Tee,${categoryId},P1-S,not-a-price`,
    ].join('\n');
    expect(validateCatalogCsv(csv)[0]?.product).toBeNull();
    expect(() => validateCatalogCsv('sku,name\nP1-S,Tee')).toThrow('missing required column');
  });
});
