# Admin catalogue authoring API

## Implemented
- MFA-protected and permission-scoped product listing.
- Product creation with strict validation, active category/brand/tax-category checks, SKU variants and INR minor-unit prices.
- Product creation is transactional; audit event records actor, product, variants and request correlation ID.
- Duplicate product code, slug, SKU or barcode returns a conflict response.
- Publish endpoint checks for at least one active priced variant and category before changing product state.

## API
- GET /api/v1/admin/catalogue/products?page=1&pageSize=25&status=DRAFT
- POST /api/v1/admin/catalogue/products
- POST /api/v1/admin/catalogue/products/:productId/publish

## Security
- Requires OIDC JWT, MFA authentication context and server-side global catalogue permissions.
- Never accepts client-supplied product status or actor identity.
- Product create starts in DRAFT; publishing is a separate permission.
- Product media, inventory, tax calculations and search indexing are separate workstreams.
