# Admin catalogue authoring

## APIs
- `PATCH /api/v1/admin/catalogue/products/:productId` — update product master, SEO, category, brand, tax category and sourcing strategy.
- `POST /api/v1/admin/catalogue/products/:productId/archive` — archive without deleting historical order references.
- `POST /api/v1/admin/catalogue/products/:productId/variants/:variantId/price` — append a new effective-dated price row and close the prior active price.
- Existing create/list/publish endpoints remain available.

## Guardrails
- Staff MFA and catalogue permissions are required.
- Category, brand and tax-category references must be active.
- Product prices are immutable history; price changes close the previous row and append a new row.
- Publishing requires active variants, current prices, category membership and a positive shipping weight for every variant.
- Archived products cannot be edited or republished through this API.
- Product/price actions are audited without copying unnecessary customer data.

## Remaining authoring work
Bulk CSV import, variant editing, attribute assignment, maker-checker approval, media upload/CDN processing and public product image URL generation remain separate phases. No storage bucket or upload credentials are provisioned.
