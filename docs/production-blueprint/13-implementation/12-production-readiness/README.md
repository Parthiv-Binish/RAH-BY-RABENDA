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
