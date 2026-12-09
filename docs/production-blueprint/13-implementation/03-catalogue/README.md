# Phase 4 — Product catalogue

## Implemented
- Product and sellable variant/SKU separation.
- Unique product code, slug, SKU and optional barcode constraints.
- Hierarchical category mapping with exactly one primary category per product.
- Product and variant attribute values with typed value columns.
- Effective-dated INR prices in integer paise, with historical price rows preserved.
- Product media references store object keys only; signed/public URLs are issued by a future media adapter.
- Collections and product ordering.
- RLS enabled and browser role grants revoked for all catalogue tables.
- Public category list, filterable product list with keyset cursor pagination, and product detail API.
- API tests for opaque cursor encoding and invalid cursor rejection.

## Rules
- Product is not a sellable SKU; all stock and order lines reference a variant.
- SKU is unique and never reused. Barcode is unique when present.
- Prices are integer minor units and effective-dated; do not float or rewrite completed order snapshots.
- Publishing requires active variants, category, tax category, approved media/alt text and validated price.
- Uploaded assets must be validated, scanned where appropriate, re-encoded and stripped of EXIF metadata.

## Pending
- Admin CRUD/import/validation and approval workflow.
- Storefront PLP/PDP integration, search facets, sorting and collections endpoints.
- Object-storage adapter and responsive image derivatives.
- PostgreSQL integration tests, including duplicate SKU/barcode and primary category constraints.
