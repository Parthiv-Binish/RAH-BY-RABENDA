# Phase 4 — Catalogue

## Implemented
- PostgreSQL schema for products, categories, brands, attributes, variants, effective-dated prices, media and collections.
- Public category, product listing/search and product detail APIs with cursor pagination.
- MFA-protected admin product list and transactional product creation.
- Strict validation for product code, slug, SKU, barcode, INR minor-unit price and compare-at price.
- Active category, brand and tax-category checks before creation.
- Product creation starts in DRAFT; publish is a separate permission and checks active priced variants plus category mapping.
- Audit event records actor, product, variants and request correlation ID.

## API routes
- GET /api/v1/catalogue/categories
- GET /api/v1/catalogue/products?q=&category=&department=&limit=&cursor=
- GET /api/v1/catalogue/products/:slug
- GET /api/v1/admin/catalogue/products
- POST /api/v1/admin/catalogue/products
- POST /api/v1/admin/catalogue/products/:productId/publish

## Security
- Public APIs return only ACTIVE products and PUBLIC media.
- Admin authoring requires verified OIDC identity, MFA authentication context and server-side global permissions.
- Client cannot set product status or actor identity.
- SKU/barcode uniqueness is enforced by PostgreSQL constraints.

## Pending
- Product edit/archive, bulk import with dry-run validation and maker-checker approval.
- Admin UI, media upload pipeline, object storage/CDN and responsive derivatives.
- Attribute/variant matrix editor, collections and merchandising rules.
- Search facets, sorting and ranking; PostgreSQL integration tests for duplicate SKU/barcode and publish races.
