# Catalogue bulk CSV import

## Staff workflow
- `POST /api/v1/admin/catalogue/imports/preview` — validate a CSV and create an immutable preview job.
- `GET /api/v1/admin/catalogue/imports` — list recent jobs.
- `GET /api/v1/admin/catalogue/imports/:jobId` — inspect row/product errors and job status.
- `POST /api/v1/admin/catalogue/imports/:jobId/commit` — commit a fully valid job.

All endpoints require staff MFA and the corresponding catalogue import permission. Preview and commit are intentionally separated; the uploader cannot commit their own import. A different Product Manager or platform administrator must commit it.

## CSV format
One row represents one sellable variant. Repeat the product-level fields for each variant of the same product.

```csv
productCode,slug,name,description,categoryId,brandId,taxCategoryId,sourceStrategy,sku,barcode,variantName,weightGrams,priceMinor,compareAtMinor
RAH-TEE-01,everyday-tee,Everyday Tee,Soft cotton tee,<category-uuid>,,,,RAH-TEE-01-BLK-M,,Black / M,250,129900,149900
RAH-TEE-01,everyday-tee,Everyday Tee,Soft cotton tee,<category-uuid>,,,,RAH-TEE-01-BLK-L,,Black / L,270,129900,149900
```

Supported columns: `productCode`, `slug`, `name`, `description`, `categoryId`, `brandId`, `taxCategoryId`, `sourceStrategy`, `sku`, `barcode`, `variantName`, `weightGrams`, `priceMinor`, `compareAtMinor`. Required columns are productCode, slug, name, categoryId, sku and priceMinor. Amounts are integer INR paise. Maximum payload is 800 KB and 1,000 variant rows.

## Controls
- Strict CSV quoting, duplicate header, column-count and supported-header validation.
- Rows with the same product code are grouped into one product; inconsistent product-level fields and duplicate SKUs/slugs are rejected.
- Category, brand, tax category and existing catalogue uniqueness are checked during preview and active references are rechecked at commit.
- A job with any invalid product cannot be committed. Fix the source and create a new preview job.
- Import commit is transactional and idempotent by job status; product, variant, price and audit rows commit together.
- Products are created as DRAFT. Initial prices remain pending Finance approval; imports never publish products or bypass product maker-checker.
- Product and price maker attribution remains with the uploader; a second authorised staff member commits the import.

## Operational limitations
The endpoint accepts CSV text in a JSON request; no browser upload UI or spreadsheet parser is included yet. Jobs and row-level errors are retained in the database. A failed commit rolls back the entire job and can be retried after resolving the underlying conflict.
