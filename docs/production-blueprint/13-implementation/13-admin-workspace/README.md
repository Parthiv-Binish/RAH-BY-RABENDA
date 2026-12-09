# Phase 63 — staff workspace completion

**Status:** In progress. Secure catalogue proxy and first maker-checker UI delivered; full operational workspace remains in progress.

## Delivered in this phase

- Added a catch-all same-origin Next.js proxy for catalogue admin API routes not yet given dedicated storefront handlers.
- Proxy requires an authenticated, refreshed server-side staff session.
- Proxy forwards the bearer token server-to-server; it never exposes it to browser JavaScript.
- State-changing methods require same-origin validation.
- Path segments are strictly validated and encoded; request payloads are limited to 1 MiB.
- Production API origin must be configured and use HTTPS; development may use localhost.
- Added a staff price-approval queue to the catalogue workspace. API remains the authority for MFA, RBAC and maker-checker enforcement; successful approvals are audited by the API.
- Replaced the stale staff OIDC guide with documentation that matches the actual `jose`-based JWE/PKCE implementation.

## Remaining admin UI work

1. Product edit form for product metadata, SEO, brand, tax category and category mapping.
2. Variant list and edit workflow, with SKU immutability and validation rules retained in the API.
3. Product media workflow: signed upload intent, browser upload, completion verification, media ordering and deletion.
4. Product attribute definition and assignment screens.
5. CSV import workflow: preview, row-level errors, import job history, and separate maker-checker commit.
6. Publish/archive workflow with completeness feedback and clear maker-checker restrictions.
7. Staff dashboard for order, return, shipment, grievance and privacy request queues.
8. Audit history and role/permission-aware navigation.

## Verification

- CI must pass migration, seed, lint, typecheck, unit/integration test and production build steps.
- Add route-handler and UI tests for authenticated proxy behavior, invalid origins, invalid paths, oversized requests, upstream errors and price approval outcomes.
- Complete end-to-end tests with actual provider-issued MFA tokens and provisioned staff roles before release.

## Release limitations

This phase does not create a production identity provider, Neon project, media bucket, staff accounts or production secrets. No customer data or real production secrets are to be used in test fixtures. Razorpay remains disabled. The admin UI is not complete until the remaining screens and operational UAT are complete.
