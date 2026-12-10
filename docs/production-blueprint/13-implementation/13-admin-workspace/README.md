# Phase 63 — staff workspace completion

**Status:** In progress. Secure catalogue proxy, maker-checker queue, product editor, variant/price workflow, media lifecycle, attribute authoring/assignment and CSV import preview/commit UI are delivered on `feat/admin-workspace`. Category CRUD and reference-data selectors are now implemented with the existing master-data permission; end-to-end staff MFA UAT remains dependent on configured identity-provider credentials and provisioned staff accounts.

## Delivered in this phase

- Added a catch-all same-origin Next.js proxy for catalogue admin API routes not yet given dedicated storefront handlers.
- Proxy requires an authenticated, refreshed server-side staff session.
- Proxy forwards the bearer token server-to-server; it never exposes it to browser JavaScript.
- State-changing methods require same-origin validation.
- Path segments are strictly validated and encoded; request payloads are limited to 1 MiB.
- Production API origin must be configured and use HTTPS; development may use localhost.
- Added a staff price-approval queue to the catalogue workspace. API remains the authority for MFA, RBAC and maker-checker enforcement; successful approvals are audited by the API.
- Replaced the stale staff OIDC guide with documentation that matches the actual `jose`-based JWE/PKCE implementation.

## Remaining admin workspace work

1. Category create/edit/archive screens: the current API exposes category reads for the storefront but no admin category mutation contract. Add a separately permissioned API/schema and audit events before exposing writes.
2. Complete product editor hydration for existing description/SEO fields, brand and tax-category selectors, and category assignment. The current editor safely omits untouched optional fields rather than blanking them.
3. Add enum option management to existing attribute definitions; current typed assignment controls are generated from active definitions and preserve text, number, boolean, date and enum values.
4. Add media image previews; media ordering/focal-point editing, signed upload, server-side content inspection, completion and deletion are wired.
5. Add route/UI automated tests and end-to-end tests with actual provider-issued MFA tokens and provisioned staff roles.
6. Staff dashboard for order, return, shipment, grievance and privacy request queues.
7. Add an audit-history interface and role/permission-aware navigation.

## Verification

- CI must pass migration, seed, lint, typecheck, unit/integration test and production build steps.
- Add route-handler and UI tests for authenticated proxy behavior, invalid origins, invalid paths, oversized requests, upstream errors and price approval outcomes.
- GitHub Actions CI run #714 passed an earlier branch revision. Later CI runs are authoritative for the current branch and must pass before merge.
- Complete end-to-end tests with actual provider-issued MFA tokens and provisioned staff roles before release.

## Release limitations

This phase does not create a production identity provider, Neon project, media bucket, staff accounts or production secrets. No customer data or real production secrets are to be used in test fixtures. Razorpay remains disabled. The admin UI is not complete until the remaining screens and operational UAT are complete.

## Current-main integration

This delivery is rebased on the current `main` branch. The release gate is the full CI workflow against disposable PostgreSQL, including migration/seed idempotency and concurrency, lint, typecheck, tests and production build. Production catalogue changes remain subject to server-side permissions, maker-checker approvals and audit events.
