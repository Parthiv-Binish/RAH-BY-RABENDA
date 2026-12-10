# Independent Engineering Audit — 2026-12-10

## Scope and evidence

Repository: Parthiv-Binish/RAH-BY-RABENDA
Audited base: main
Base commit: f5193f7f797a8398354e9717b4fb94fc6acbc5dd (initial audit baseline)
Audit evidence branch: audit/independent-security-quality-review
Remediation PR: #89 (merged)

This is a repository-level static review plus verification of GitHub Actions and deployment evidence. At the time of the initial static audit, no production credentials, live customer data or production database were accessed. Subsequent lead verification on 10 December 2026 used read-only Neon queries to confirm migration/seed ledgers and aggregate schema/role counts; no credentials were exposed, no customer PII was read, and no production data was modified. Findings distinguish confirmed code/configuration facts from risks requiring runtime or deployment validation.

## CI and build verification

The latest successful full GitHub Actions run inspected for main was run 48499670009 on commit f75de1526c9c52aad1734cf563f46cb97f30c429:
- Conclusion: SUCCESS
- Install dependencies: success
- Apply database migrations: success
- Apply reference data seeds: success
- Lint: success
- Typecheck: success
- Tests: success
- Production build: success

Run: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48499670009

A separate run on branch build/phase-65-inventory-visibility (run 48414644495) failed. It is not the latest main run and must not be reported as a current main-branch CI failure. Its job logs were not used to infer a defect in main.

CI uses PostgreSQL 17 service, frozen pnpm lockfile, migrations and seeds before quality checks. This is a useful baseline. It does not by itself prove production Neon configuration, production secrets, or production deployment health.


### Production verification update — 10 December 2026
- Neon production project: read-only verification found 28 applied migrations, 15 applied seed batches, 107 public application tables, 13 roles, 62 permissions and 4 departments. The `data_retention_policies` table has 0 configured rows; `privacy_requests` and `consent_events` are both empty on this new database.
- The warehouse manager has distinct `inventory.count.create`, `inventory.count.submit` and `inventory.count.approve` grants. A follow-up authorization PR (#80) added regression tests preventing `inventory.read` alone from creating or submitting counts.
- The production Vercel deployment `dpl_DHisx9AvGiF2wgGyx8EGUTPTS4jk` reached READY after running migrations and seeds. The connected Vercel project has no configured API origin, and no public HTTP smoke test or production API runtime test has been verified.
- The Neon `rah_app_runtime` role has read/write access to `public`, no membership in `neondb_owner`, and no usage on `app_private`; the direct owner connection is reserved for migrations/seeds. Neon Auth's default email/password sign-up and localhost access were disabled pending an approved identity-provider integration.
- The connected Render workspace has no RAH API/worker services. Its blueprint plan is blocked by missing payment information. Production Redis, OIDC, media-storage and API-origin settings remain outstanding.
- The Neon project is on a low-retention configuration (6-hour history retention); production backup/restore objectives and a restore drill remain unapproved/unverified.

## Findings

### AUD-01 — API Helmet CSP is disabled; storefront CSP is configured
- Severity: Low (defence-in-depth; no exploit demonstrated)
- Files: apps/api/src/app.ts, apps/storefront/next.config.ts
- Evidence: API Helmet is registered with contentSecurityPolicy: false. However, the storefront Next.js config already emits a CSP including default-src, object-src, frame-ancestors, script-src and connect-src directives, plus HSTS in production.
- Impact: API responses do not receive a CSP from Helmet. This is not a storefront CSP omission and is not proof of an exploitable XSS path.
- Recommended fix: Keep the API/browser-document distinction explicit. Verify the configured storefront CSP against deployed scripts, image/media hosts and actual response headers; consider nonce-based script policy as a separate hardening task if compatible with the rendering architecture.
- Verification: Browser-test production-like responses and check CSP violations; do not blindly add a second conflicting CSP.

### AUD-02 — No application-level request throttling is visible in the API foundation
- Severity: Medium (abuse/availability risk)
- Files: apps/api/package.json, apps/api/src/app.ts
- Evidence: API dependencies do not include a Fastify rate-limit plugin, and buildApp does not register a global limiter. Reviewed consent and privacy-request routes also have no route-level throttle.
- Impact: Repeated requests to consent, privacy-request and commerce endpoints may consume database/API capacity. Infrastructure-level throttling may exist outside this repository; it was not verifiable here.
- Recommended fix: Coordinate a shared, Redis-backed rate-limit policy with the lead. Apply stricter limits to login/session-adjacent flows, privacy request creation and checkout; do not drop verified provider retries.
- Verification: Load-test limits across multiple API instances and verify 429 responses and Retry-After.

### AUD-03 — Dependency advisories remediated; residual lower-severity advisories remain
- Initial severity: High; current status: High/Critical findings remediated, moderate/low review outstanding.
- Files: apps/api/package.json, pnpm-lock.yaml, .github/workflows/ci.yml, .github/dependabot.yml
- Initial evidence: GitHub Actions run 48493269448 reported 11 advisories: 7 high, 3 moderate and 1 low. High findings included Fastify `5.4.0` and Zod `4.0.5`.
- Remediation: Main commit `f75de1526c9c52aad1734cf563f46cb97f30c429` pins Fastify to `5.12.2`, Zod to `4.6.6`, updates the workspace lockfile, narrows Fastify's unknown error-handler value safely, adds a full-graph `pnpm audit --audit-level=high` gate, and configures weekly grouped Dependabot updates.
- Verification: Main CI run 48499670009 completed successfully, including migrations, seeds, idempotency/concurrency checks, lint, typecheck, 124 tests, full dependency audit and production build. The audit reported 2 residual advisories: 1 moderate and 1 low; no high-severity advisory blocked the run.
- Remaining action: Inspect the exact moderate/low advisories and decide whether to upgrade or document a time-bounded acceptance. Do not describe the dependency graph as vulnerability-free.
### AUD-04 — Authentication integration tests do not exercise a complete signed-token lifecycle
- Severity: Medium (coverage gap)
- Files: apps/api/src/modules/access/guards.test.ts, apps/api/src/modules/identity/oidc.ts, apps/storefront/src/lib/auth.ts, apps/storefront/src/app/api/auth/callback/route.ts
- Evidence: Checked-in API guard tests cover missing bearer token and unconfigured OIDC. Test inventory does not show a complete integration suite for valid/invalid JWT signatures, issuer/audience/expiry, nonce/state replay, refresh-token rotation, logout, or MFA claim enforcement across the browser/API boundary.
- Impact: Important authentication and authorization regressions may pass unit-level checks.
- Recommended fix: Add isolated tests using generated signing keys and a mocked OIDC provider. Cover issuer/audience mismatch, expired tokens, nonce/state mismatch, missing MFA, refresh failure/rotation and customer-vs-staff identity separation.
- Verification: Run without external identity-provider credentials and include negative cases for every protected route family.

### AUD-05 — Storefront security headers and accessibility need deployment-level verification
- Severity: Low/Medium (deployment verification gap)
- Files: apps/storefront/next.config.ts, apps/storefront/src/app/layout.tsx, storefront routes and global styles
- Evidence: Next config already sets CSP, HSTS in production, Referrer-Policy, Permissions-Policy, X-Frame-Options, nosniff and other hardening headers. Source inspection cannot establish what a deployed CDN/host actually serves, nor keyboard/screen-reader behavior in a real browser.
- Recommended fix: Verify deployed response headers and run axe-core/WCAG checks plus keyboard-only and screen-reader smoke tests on home, collection, product, cart, checkout and admin flows.
- Verification: Test production-like preview URLs at desktop and mobile breakpoints; capture actionable violations with selectors and screenshots.

## Positive controls observed

- API staff permission guard verifies OIDC identity before MFA and database-backed permission checks.
- Staff permission grants are scoped by global/store/warehouse scope and can expire.
- Sensitive staff routes reviewed for catalogue, orders, support and inventory use permission checks; inventory warehouse listing additionally checks MFA and scoped inventory.read grants.
- Production configuration validation requires HTTPS origins, Neon database URL, database TLS, Redis and OIDC configuration.
- Migration runner rejects Neon pooled endpoints, applies each migration transactionally and checks immutable SHA-256 checksums.
- Session and OIDC transaction cookies are encrypted, HttpOnly and SameSite=Lax; production cookies use Secure.
- Razorpay routes are mounted only when explicitly enabled and all required credentials are configured.
- CI uses a disposable PostgreSQL service and runs migrations, seeds, lint, typecheck, tests and build.

## Not verified / blockers

1. Original audit run 48493269448 identified 7 high, 3 moderate and 1 low advisory. PR #89 is merged and patched Fastify/Zod plus the vulnerable transitive package. Main CI run 48499670009 passed, including the high-severity dependency audit. The full dependency graph still reports 1 moderate and 1 low advisory; their exact package impact must be reviewed before declaring the dependency graph clean.
2. Neon production schema, migration/seed ledgers, Vercel environment-variable metadata and Neon Auth settings were inspected. No external OIDC tenant/client credentials or production S3 bucket is configured; Render has no RAH API/worker/Redis service, and its blueprint plan is blocked by missing payment information. No custom production domain or public HTTP smoke test is verified.
3. No authenticated browser session or production-like UI was available for end-to-end, accessibility, performance or penetration testing.
4. Dependency remediation is merged in main and the full high-severity audit gate passes. One moderate and one low advisory remain to be reviewed; no clean bill of health is claimed.
5. No production load test, backup/restore test, disaster-recovery test or live migration rollback test was performed.
6. Main now contains the dependency remediation, full audit gate, Dependabot configuration, Neon migration/seed configuration isolation and the audit report. Rate limiting, expanded OIDC lifecycle tests and runtime/browser checks remain outstanding.

## Recommended priority

1. Review and remediate the remaining moderate and low dependency advisories.
2. Add shared request throttling with special handling for payment webhooks.
3. Add OIDC/session integration tests with generated keys and replay/refresh cases.
4. Verify storefront security headers and run automated/manual accessibility checks against a preview deployment.
5. Perform production-like Neon migration, restore and load tests before launch.

## Approval statement

This audit does not certify legal, security, accessibility, tax or production compliance. Findings are limited to the inspected repository snapshot and CI evidence. Production release approval remains conditional on the outstanding verification above.