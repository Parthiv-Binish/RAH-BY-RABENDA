# Phase 33 — Catalogue product editing workspace

## Scope delivered

- Added a staff-authorized product detail endpoint at `GET /api/v1/admin/catalogue/products/:productId`.
- The detail response is an explicit allowlist of editable master fields, primary category and status; it does not expose internal audit or supplier data.
- Added a protected storefront editor at `/admin/catalogue/:productId`, reachable from the catalogue product list.
- Product editing supports name, description, primary category, sourcing strategy and SEO metadata.
- Variant editing supports barcode, variant name and shipping weight.
- Price changes use the existing effective-dated price endpoint and remain pending until a different authorised staff member approves them.
- Existing server-side validation, OIDC/MFA/RBAC, maker-checker, audit logging and active-product return-to-review rules remain authoritative.

## Safety and workflow notes

- Product code and slug are intentionally immutable in this editor to avoid breaking SKU references and public URLs.
- Product master and variant edits do not bypass the existing publish workflow.
- Price values are integer INR paise; no floating-point currency writes are sent.
- The editor does not create customer identities or weaken the staff/customer identity boundary.
- Product media upload, typed attribute assignment, variant creation/discontinuation and CSV import commit remain separate workflows.

## Validation

CI is the acceptance gate for this phase: migrations, seed data, lint, typecheck, tests and production build must pass before merge.
