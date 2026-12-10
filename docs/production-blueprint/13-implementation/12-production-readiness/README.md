# Production readiness and release gates

**Phase:** 29  
**Status:** Release-gate definition complete; production execution blocked on business-owned infrastructure and operator evidence.  
**Owner:** Business owner with engineering, security, finance, privacy and operations leads.

This checklist is an execution control, not a declaration of production readiness or legal compliance. A gate is complete only when its evidence is linked from the release record and reviewed by its accountable owner.

## 1. Environment and infrastructure

- [ ] Provision a new Neon project under a business-controlled Neon organization and billing owner. Do not reuse the Vercel-managed personal project currently visible to the connected Neon account.
- [ ] Select an approved region after documenting data-flow, contractual, latency and legal requirements. Do not assume the Render Singapore staging region satisfies India log-residency obligations.
- [ ] Create separate least-privilege application, migration, backup and reporting roles. The API must not connect as the Neon owner.
- [ ] Store the pooled DATABASE_URL and direct DATABASE_URL_UNPOOLED only in protected server-side secrets. Enable verified TLS.
- [ ] Create isolated development, staging and production branches. Staging/preview data must be synthetic or lawfully minimised.
- [ ] Configure Redis/queue, S3-compatible private media storage, CDN, domain, DNS, TLS and email/SMS providers only after vendor and contract review.
- [ ] Set quotas, alerts, compute sizing, maintenance windows and access restrictions; record expected monthly costs and billing owner.

## 2. Database and recovery

- [ ] Apply every immutable migration to a disposable Neon branch using the direct connection.
- [ ] Run seeds only in the intended non-production environment; production seed execution must be explicitly reviewed.
- [ ] Verify application privileges, schema ownership, grants, indexes, constraints, transaction boundaries and query plans.
- [ ] Define approved RPO/RTO and confirm Neon history/PITR retention meets them; document what is and is not covered by provider history.
- [ ] Produce encrypted off-platform backups using a dedicated backup identity and protected destination.
- [ ] Restore a backup into an isolated branch and validate row counts, order/payment/inventory invariants and application smoke tests.
- [ ] Record restore duration, data-loss window, operator, evidence and corrective actions.

## 3. Identity, access and application security

- [ ] Configure the production OIDC issuer, JWKS URL, audience and client credentials in the correct secret stores.
- [ ] Verify provider access-token audience, issuer, expiry, signing algorithm, key rotation and claim mapping against the actual IdP.
- [ ] Verify MFA evidence (amr/acr) for staff operations and confirm least-privilege role/scope grants.
- [ ] Test session encryption key strength, rotation, cookie HttpOnly, Secure, SameSite, expiry, CSRF protections and logout/refresh behavior.
- [ ] Test authorization at API boundaries for every customer, staff, admin and webhook route; UI hiding is not authorization.
- [ ] Add/verify rate limits and abuse controls for authentication, privacy requests, support intake, checkout and public catalogue endpoints. Use a shared store in multi-instance production.
- [ ] Verify request size limits, input validation, output minimisation, CORS allowlist, CSP decision, security headers, dependency scanning and secret scanning.
- [ ] Complete independent penetration testing and remediate all critical/high findings before launch.

## 4. Privacy, consent and India compliance

- [ ] Map each personal-data field to purpose, lawful basis, collection point, recipient/processor, retention and deletion rule.
- [ ] Publish a counsel-approved privacy notice, terms, cookie notice, shipping, cancellation, return/refund and grievance disclosures with all legal entity/contact placeholders replaced.
- [ ] Test that optional analytics/advertising tags and server-side events remain blocked until affirmative consent; test reject, customise, withdraw and preference persistence.
- [ ] Verify purpose/channel-specific consent, notice/version evidence, withdrawal and marketing suppression.
- [ ] Exercise privacy access, correction, erasure and grievance workflows with identity verification, retention exceptions, audit trail and response deadlines.
- [ ] Confirm the current commencement and applicability of the DPDP Act/Rules, Consumer Protection (E-Commerce) Rules, Legal Metrology, GST and IT Act/SPDI requirements with Indian counsel.
- [ ] Before 1 January 2027, validate the applicable 2026 E-Commerce Amendment Rules obligations, including entity/contact disclosure, grievance handling, sponsored listings, price-reduction history and annual dark-pattern self-audit/certificate where applicable.
- [ ] Confirm CERT-In applicability, six-hour incident reporting process, designated Point of Contact, time synchronisation and secure 180-day ICT log retention in India where required.
- [ ] Confirm processor agreements, cross-border transfers, vendor subprocessors, deletion commitments and incident notification SLAs.
- [ ] Run a dark-pattern review across product discovery, promotions, cart, checkout, consent, cancellation and account deletion.

## 5. Commerce, finance and operations

- [ ] Approve shipping fee, service coverage, delivery promise, cancellation and return policy; unset shipping configuration must continue to fail closed.
- [ ] Validate GST registrations, HSN/SAC, tax-inclusive price treatment, place-of-supply logic, invoice numbering, credit notes and e-invoice applicability with the accountant.
- [ ] Verify packaged-commodity declarations and country-of-origin/importer fields for applicable products.
- [ ] Test inventory reservation expiry, concurrent checkout, stock ledger integrity, order transitions and idempotency under retries.
- [ ] Complete customer-facing checkout, order history, cancellation, return, refund and support UAT with payment providers disabled.
- [ ] Keep Razorpay and courier integrations disabled until the business explicitly approves provider onboarding, credentials, webhook verification, reconciliation and UAT.
- [ ] Verify finance journal balancing, invoice/credit-note snapshots, refund approvals and reconciliation evidence.
- [ ] Train staff on catalogue maker-checker, order fulfilment, grievance queue, privacy requests, returns and incident escalation.

## 6. Release engineering and observability

- [ ] Require frozen dependency installs, lint, typecheck, unit/integration tests and production builds in CI.
- [ ] Run migrations against disposable PostgreSQL/Neon test branches in CI; do not use production credentials in CI.
- [ ] Verify deployment rollback, forward-fix strategy, graceful shutdown, health checks and worker retry/dead-letter handling.
- [ ] Configure structured logs with PII/credential redaction, metrics, traces, alert routing and on-call ownership.
- [ ] Verify log access controls, retention, India residency where required, NTP synchronisation and export/restore.
- [ ] Perform staging smoke, accessibility, responsive, browser/device, load and failure-mode tests.
- [ ] Record change approval, deployment SHA, migration set, operator, rollback owner and post-release monitoring window.

## 7. Go/no-go record

The release owner must attach:

1. CI run URL and successful commit SHA.
2. Neon project/branch identifiers (never connection strings), role/grant review and migration report.
3. Backup and restore drill report with measured RPO/RTO.
4. Security assessment and remediation evidence.
5. Privacy/legal/tax review sign-offs and published policy URLs.
6. UAT evidence from customer, staff, finance and fulfilment workflows.
7. Incident-response contacts, CERT-In Point of Contact and on-call rota.
8. Rollback plan and explicit go/no-go decision.

**Current known blockers:** no business-owned production Neon project or production database secrets; no configured production OIDC/IdP; no verified India log archive/incident PoC; no vendor storage/CDN credentials; no approved legal-entity, tax and shipping disclosures; no restore drill or independent security test. No production deployment is authorised while these remain open.

## 8. Latest connected-environment evidence (2026-12-10)

The following are observations from the connected GitHub, Vercel and Neon resources; they are not launch approval:

- GitHub main contains the storefront, catalogue/admin, checkout, customer support, privacy, inventory, manual shipment and refund-approval code paths. The manual shipment workspace commit passed the full PostgreSQL-backed CI workflow.
- The connected Neon project currently exposes a `main` branch and a `staging` branch. Read-only inspection of both returned 28 applied migrations and 15 seed-run records, but zero products, categories, orders and app users. The SQL session connected as `neondb_owner`. The `rah_app_runtime` role exists and is not a superuser, but a read-only grant audit found SELECT, INSERT, UPDATE and DELETE on all 107 public tables. This is broad table-wide DML access, not demonstrated least privilege; scope grants by module/operation and add negative authorization tests before production.
- The connected Vercel project has production environment entries for `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DATABASE_SSL`, `WEB_BASE_URL` and `PAYMENTS_ENABLED=false`. Environment-variable names and non-secret settings were inspected without decrypting secrets. The production database variable comments describe an owner connection; this must be replaced with a verified least-privilege runtime role before launch.
- The inspected Vercel environment list did not contain the production API origin or OIDC issuer/JWKS/audience/client configuration. The connected Render workspace has no RAH API web service and no Render PostgreSQL instance; it has only a free Redis-compatible Key Value resource for this project. Customer/staff API connectivity and identity remain blocked until a business-approved API runtime and its required configuration are provisioned.
- The latest observed READY Vercel production deployment was built from an earlier main commit and does not include the later manual-shipment/refund changes or the newer merged storefront, inventory, privacy, audit, CRM and POS work. Do not infer that merged main commits are live until a deployment for the exact main SHA reaches READY and passes smoke tests. The latest GitHub Vercel check also reported deployment rate limiting (retry in 24 hours), so no current-main production deployment has been verified.
- Product/category catalogue data is not present in the inspected Neon main/staging branches. Business-owned catalogue data and approved content are required before a meaningful storefront launch.

These findings keep the production go/no-go decision **NO-GO** until the owner, least-privilege access, identity/API configuration, catalogue data, deployment SHA, backup/restore and legal/security evidence are resolved.


## 9. Additional code-side implementation evidence (2026-12-10)

The following features have since been merged to GitHub main through separate pull requests with PostgreSQL-backed CI:

- **Storefront catalogue:** cursor-based product pagination for collection and search pages, with safe same-origin catalogue proxying and loading/error states.
- **Admin media:** verified public-media preview URLs, upload/complete workflow, alt-text editing and audited removal. Storage keys are not returned to the browser.
- **Inventory:** per-warehouse/per-variant reorder point and suggested quantity configuration. Low-stock status no longer assumes a universal hard-coded quantity; alerts are inactive until an authorised warehouse manager configures policy.
- **Privacy:** verified, assigned erasure requests can create audited dry-run deletion/anonymisation/processor-propagation preview records. The feature intentionally cannot execute deletion or contact processors.
- **Audit:** platform-admin-only redacted audit history API and viewer; raw before/after JSON snapshots are not exposed in the viewer.
- **CRM:** campaign drafts, approved channel-matched templates, active-segment validation, future scheduling, maker-checker approval and pause controls. No delivery worker or outbound messaging provider is enabled.
- **POS:** store-scoped MFA-protected terminal/session controls, opening float, expected-versus-counted cash, variance reason and independent manager review. POS sales, tenders, refunds and inventory posting are not yet enabled.
- **Database rollout gap:** the last read-only Neon inspection found 28 applied migrations and 15 seed-run records on each connected branch. The repository now contains migrations through 0031 and seeds through 0020; the newly merged migrations/seeds have passed disposable PostgreSQL CI but have not been applied to the connected Neon branches.
- **CI:** the POS implementation's PostgreSQL migration/seed idempotency, lint, typecheck, tests, dependency audit and build all passed before merge. Main commit after the latest merged code is `dcd78e8f1b765097431d3e22503c67e09a241737`; main CI run `48527075191` completed successfully, including the production build.
- **Deployment verification:** Vercel production deployment history still shows latest READY deployment at commit `c7b515f02ae0d7b7d6160bd91559b70bfcadd00a`; no production deployment exists yet for `7b2d18ba2fb793dbdea7267aee607c7ca0699963`. Do not treat the latest main build as deployed.
- **India postal master data:** the official data.gov.in importer is still a draft PR. It requires a business-held `DATAGOVINDIA_API_KEY` and staging reconciliation of source state names. No postal dataset has been imported; the live India Post CEPT validation endpoint also requires server-IP whitelisting.

These code additions improve workflow coverage but do not change the production NO-GO decision. Production still lacks verified API runtime/OIDC configuration, business-approved least-privilege database grants, approved catalogue data, a current-main production deployment and smoke tests, backup/restore evidence, independent security review, and legal/tax/vendor approvals.


## 10. Further merged code additions

- **Customer returns:** PR #132 added return-item quantity capture and validation against fulfilled quantities, with transactional reservation/release and audit handling.
- **CRM audience controls:** PR #131 added campaign audience preview and segment-selection controls. This is still preview-only; no outbound message provider or delivery worker is enabled.
- **Finance workspace:** PR #129 added read-only invoice, journal and reconciliation registers with permission checks.
- **Credit notes:** PR #133 added a maker-checker workflow that can issue an aggregate credit note only after a succeeded refund and issued invoice are revalidated. Finance enters the taxable value and CGST/SGST/IGST/cess split manually; the total must equal the settled refund. Invoice party/place-of-supply snapshots are retained and issuance is immutable. The workflow does not calculate GST or provide line-level HSN/SAC credit-note items, so accountant/tax review remains mandatory.
- **Latest repository schema:** migrations through `0032` and seeds through `0022` are present in main. These have passed disposable PostgreSQL CI; the connected Neon branches have not yet been updated from the last observed 28 migrations / 15 seed runs.

These additions do not remove the production NO-GO conditions. No payment, courier, email/SMS/WhatsApp provider was enabled and no production database migration or deployment was executed.
