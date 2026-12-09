# Variant and attribute authoring

## Staff APIs
- `GET /api/v1/admin/catalogue/attributes?appliesTo=PRODUCT|VARIANT` — list active attribute definitions and enum options.
- `POST /api/v1/admin/catalogue/attributes` — create a controlled attribute definition and its enum values.
- `GET /api/v1/admin/catalogue/products/:productId/variants` — list variant metadata, approved current prices and assigned attributes.
- `PATCH /api/v1/admin/catalogue/products/:productId/variants/:variantId` — update barcode, display name, shipping weight and dimensions.
- `PUT /api/v1/admin/catalogue/products/:productId/attributes` — replace product-level attribute assignments.
- `PUT /api/v1/admin/catalogue/products/:productId/variants/:variantId/attributes` — replace variant-level attribute assignments.

All authoring actions require staff MFA and catalogue permissions. Attribute definitions are managed by Product Manager and platform administrators; product/variant values use the catalogue product-write permission.

## Data rules
- Attribute data types are TEXT, NUMBER, BOOLEAN, DATE and ENUM.
- ENUM assignments reference an active option belonging to that exact definition.
- Attribute assignments are type-checked server-side; required active definitions must be present.
- A replacement request is atomic and replaces the complete assignment set for that record.
- Variant SKU is immutable through this endpoint; barcode uniqueness remains enforced by PostgreSQL.
- Variant metadata and attribute changes return an active product to IN_REVIEW, record the maker and clear prior approval. A different staff member must republish it.
- Public product detail returns product and active-variant attributes; unapproved prices are never exposed.

## Remaining catalogue work
Bulk CSV import, media upload/CDN delivery, variant discontinuation governance, attribute-definition editing/deactivation and a dedicated admin UI remain pending. No storage provider or upload credentials are provisioned.
