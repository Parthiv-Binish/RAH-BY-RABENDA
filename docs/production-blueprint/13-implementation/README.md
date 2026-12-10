# Implementation workspace

Implementation is tracked separately from the production blueprint. Each phase must produce code, tests, operational evidence and updated documentation before moving to the next phase.

## Folder order
1. `00-foundation` — repository standards, environment boundaries and architecture decisions.
2. `01-identity-access` — authentication, staff MFA, RBAC, session controls and audit.
3. `02-master-data` — controlled masters and admin governance.
4. `03-catalogue` — products, categories, attributes, variants and media.
5. `04-storefront` — discovery, PDP, cart, customer account and CMS.
6. `05-commerce` — checkout, pricing, inventory reservations, payment and orders.
7. `06-operations` — procurement, warehouse, POS and fulfilment.
8. `07-crm-marketing` — consent-aware CRM, support and campaigns.
9. `08-finance` — returns, refunds, reconciliation and reporting.
10. `09-launch` — hardening, migration, UAT, recovery and launch.

## Rules
- Work on a feature branch; never push unfinished work directly to `main`.
- Keep each folder independently documented with scope, dependencies, acceptance tests and owner.
- Add migrations and RLS/authz tests with every database feature.
- No real secrets, production PII or live payment credentials in Git.
- Do not claim legal compliance until the actual implementation and notices are reviewed and tested.
- Keep unresolved provider, legal and commercial decisions documented; use safe disabled defaults.

## Current phase status
- Phase 0 discovery: existing blueprint reviewed; owner-specific commercial decisions remain open.
- Phase 1 foundation: pnpm workspace, storefront/API shell, shared contracts and CI implemented; refreshed toolchain CI validation pending.
- Phase 2 identity/access: identity/RBAC/audit/consent schema, OIDC verifier, scoped authorization and tests implemented; provider configuration and live DB integration pending.
- Phase 3 master data: schema, seeds, audited department endpoints and migration/seed runners implemented; PostgreSQL integration testing and postal dataset import pending.
- Phase 4 catalogue: public search/list/detail APIs; MFA-protected product create/edit/archive/publish, effective-dated price maker-checker, variant metadata, typed product/variant attributes, public attribute detail and two-person validated CSV import APIs implemented; media upload and verified delivery APIs implemented with optional S3-compatible storage; admin UI and image processing pending.
- Phase 5 storefront: home, department/category listing and product detail pages implemented; search, wishlist, final brand assets and account integration pending.
- Phase 6 commerce: cart APIs, customer address book, checkout preflight, and transactional order status state machine implemented; transactional order creation service and idempotent place-order API with separate merchandise/shipping tax invariants and courier quotes, a signature-verified webhook receiver and server-side Razorpay order API client are implemented; customer payment initiation and checkout callback verification implemented; bounded Razorpay retries after failed/cancelled attempts (maximum three), staff refund approval/processing and refund webhook handling implemented; customer-facing Razorpay Checkout SDK/UI, provider test-account end-to-end verification, settlement reconciliation and finance sign-off remain pending.
- Phase 7 operations: stock ledger/reservation, procurement/manufacturing/shipping/POS schemas and reservation expiry worker implemented; warehouse-scoped pickup profile API and single-warehouse allocation helper implemented; remaining operational APIs and concurrency tests pending.
- Phase 8 CRM/privacy: consent APIs, cookie preference banner, privacy request API and CRM/campaign schema implemented; authenticated preference UI, message providers, campaign workers and counsel-approved notices pending.
- Phase 9 finance: invoice/credit-note/returns/settlement/reconciliation schema and balanced journal helper implemented; accountant review and provider reconciliation pending.
- Phase 10 launch: Render staging Blueprint, Vercel monorepo configuration, graceful shutdown, DB/Redis readiness and release gates documented; PR CI passed, but automated lockfile generation/commit and frozen dependency installation are implemented; all production gates remain outstanding.\n- Phase 11 admin catalogue: strict product authoring schemas, transactional create/edit/archive, effective-dated price approval, product maker-checker and attribute/variant authoring APIs implemented; admin UI pending; storage provider credentials/CDN configuration and image processing pending.

- Phase 12 catalogue governance: variant metadata and typed product/variant attributes, enum options, required-field validation, audit records and public detail exposure implemented and CI-validated.

- Phase 13 catalogue bulk import: strict CSV parsing, grouped variant validation, row-level error persistence, active reference checks, two-person commit, transactional product/variant/price creation and audit logging implemented and CI-validated.

- Phase 14 product media: optional S3-compatible signed upload URLs, MIME/size/magic-byte verification, private pending records, verified public delivery, soft deletion, audit events and deployment/env documentation implemented; provider bucket/CDN credentials and image processing remain unconfigured.

- Phase 15 media operations: hourly cleanup worker for expired pending/failed uploads and retries of soft-deleted object cleanup, with row locking, audit events and staging cron configuration implemented; CI validation pending.

- Phase 16 payment resilience: tested Razorpay attempt policy, reuse of pending provider orders, retry after failed/cancelled attempts, order payment-state reset with event/audit trail, amount consistency and a three-attempt ceiling implemented; customer-facing payment UI and live provider verification remain pending.

- Phase 17 customer address book: full replacement update endpoint with ownership locking, active Indian postal/post-office validation, safe default shipping/billing switching, immutable order address snapshots and schema validation tests implemented; customer UI and integration testing against a configured identity provider remain pending.

- Phase 18 privacy-safe address audit: create, update and deactivate operations now append transactional audit records containing only address IDs, address type and default flags; recipient names, phone numbers and address lines are excluded from audit metadata.

- Phase 19 customer order history: order detail now returns safe payment-attempt summaries, return/cancellation status and timeline events; shipment summary uses the latest shipment consistently. Corrected a response mapping bug that had swapped shipment records and order timeline data. Provider IDs and payment secrets are never exposed.

- Phase 20 payment failure visibility: verified Razorpay payment-failed webhooks now append a single order timeline event per transaction failure transition; customer order detail exposes the failure and retry history without provider payloads or credentials.

- Phase 21 idempotency retention: daily PostgreSQL cleanup worker removes expired 24-hour idempotency records in bounded 500-row batches with SKIP LOCKED; staging cron and data-retention documentation added.

- Phase 22 dependency reproducibility: CI now generates and commits the canonical pnpm lockfile to main after successful validation, then enforces frozen installs on subsequent runs; branch protection may require a maintainer fallback.

- Phase 23 frozen dependency enforcement: committed root lockfile is now mandatory for CI and every Render staging service; removed the temporary bootstrap and automatic lockfile-write job after the first canonical lockfile commit.

- Phase 24 India e-commerce compliance readiness: DPDP staged commencement, 1 Jan 2027 E-Commerce Amendment Rules, Dark Patterns, Legal Metrology, GST invoice and CERT-In controls documented. Catalogue APIs/storefront expose a 30-day prior price derived from approved effective-dated price history; legal and operational sign-off remains a launch gate.

- Phase 25 customer grievance intake: authenticated ticket create/list/detail APIs, order ownership checks, idempotency, complaint-copy receipt, 48-hour acknowledgement and one-month resolution due timestamps, customer/internal-note separation and SLA indexes implemented; staff acknowledgement queue, outbound notifications and legal officer contact details remain pending.

- Phase 26 Neon Postgres foundation: Neon is the primary managed PostgreSQL target; API traffic uses the pooled endpoint, migrations require the direct endpoint, production TLS is enforced, application pool sizing is conservative, and environment/operations/release documentation now covers Neon branches, access control, backups and recovery. Provisioning a new business-owned Neon project is blocked because the currently connected Neon organization is Vercel-managed; existing archived project is not reused. Production credentials, roles, migration rehearsal and restore drill remain release gates.

- Phase 27 provider-free checkout scope: payment and refund provider routes are not mounted by default; `PAYMENTS_ENABLED` requires explicit activation and complete Razorpay secrets. Courier integration is intentionally absent. Checkout can issue a short-lived, cart-bound manual flat-rate shipping quote only when an approved paise amount is configured; unset configuration fails closed. Manual quote policy has unit tests. Production still requires identity provider, Neon business-owned project, approved shipping fee/tax policy, end-to-end storefront workflows and release validation.

- Phase 28 privacy audit verification: address audit payload creation now uses explicit allowlist helpers, with unit tests proving that recipient names, phone numbers, street lines, postal codes and locality data are not serialised into audit metadata. This supplements the transactional audit records already present in the customer address endpoints.

- Phase 29 production release gates: added an evidence-driven go/no-go checklist covering business-owned Neon provisioning, least-privilege roles, backup/restore, OIDC/MFA verification, application security, privacy/India compliance, commerce UAT, observability and rollback. Production remains blocked until each gate has owner-reviewed evidence; this phase does not claim legal compliance or production readiness.

- Phase 30 admin workspace completion: added a protected catch-all catalogue proxy, a maker-checker price approval queue, and an accurate OIDC implementation guide. Product editing, variants, media, attributes, CSV import, publish/archive, operations dashboards and end-to-end IdP UAT remain open.

- Phase 31 operations workspace: added protected staff API proxy and read-only order, support/SLA, shipment, return and cancellation queues. Dedicated operational write forms, privacy case dashboard and role-specific UAT remain open.

- Phase 32 inventory visibility: added scoped read-only stock balance and append-only ledger APIs and a warehouse stock panel in operations. Stock mutation, transfer, cycle-count and replenishment workflows remain open.

- Phase 33 catalogue product editor: staff-authorized product detail endpoint and linked editor UI for product master fields, variant metadata, shipping weights and effective-dated price submissions. Existing maker-checker, audit, MFA/RBAC and re-review rules remain enforced; product code/slug remain immutable. CI validation pending.

- Phase 34 VPS deployment packaging: multi-target API/storefront Docker builds, private Compose network, persistent Redis, migration/seed gate, Caddy HTTPS ingress, secret-free environment template, worker cron and deployment/backup/rollback runbook implemented; API proxy permits only HTTPS or the named private Docker API origin. Application CI and container build/Compose validation passed in runs 48537929649 and 48537929605. Actual VPS, domain, production OIDC/Neon credentials, restore drill, business data and UAT remain external gates; Razorpay stays disabled.

- Phase 35 India postal master import: added an idempotent, paginated importer for the Department of Posts' official OGD PIN directory. It validates PIN/state/district fields, upserts districts, postal codes and post offices, and fails visibly on unmapped states. A protected OGD API key and current resource UUID are required; no live import or credentials are included.
