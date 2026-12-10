# Independent Engineering Audit — 2026-12-10

## Scope and evidence

Repository: Parthiv-Binish/RAH-BY-RABENDA
Audited base: main
Base commit: b769491019801e88e8eaf1a17dc6c1564d71bc7b
Audit branch: audit/independent-security-quality-review

This is a repository-level static review plus verification of the recorded GitHub Actions run. No production credentials, live customer data, or production database were accessed. Findings distinguish confirmed code/configuration facts from risks requiring runtime or deployment validation.

## CI and build verification

The latest inspected GitHub Actions run for main was run 48415227349:
- Conclusion: SUCCESS
- Install dependencies: success
- Apply database migrations: success
- Apply reference data seeds: success
- Lint: success
- Typecheck: success
- Tests: success
- Production build: success

Run: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48415227349

A separate run on branch build/phase-65-inventory-visibility (run 48414644495) failed. It is not the latest main run and must not be reported as a current main-branch CI failure. Its job logs were not used to infer a defect in main.

CI uses PostgreSQL 17 service, frozen pnpm lockfile, migrations and seeds before quality checks. This is a useful baseline. It does not by itself prove production Neon configuration, production secrets, or production deployment health.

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

### AUD-03 — High-severity dependency advisories are present in the locked dependency graph
- Severity: High (known vulnerable API dependencies)
- Files: apps/api/package.json, pnpm-lock.yaml, .github/workflows/ci.yml
- Evidence: The new dependency-audit job ran in GitHub Actions run 48493269448. Install succeeded; `pnpm audit --audit-level high` failed and reported 11 advisories: 7 high, 3 moderate and 1 low. The high findings include Fastify `5.4.0` with advisories requiring patched versions at or above `5.7.2`, `5.8.5` and `5.12.2`, plus Zod `4.0.5` with a memory-exhaustion advisory patched at `4.6.6`. Fastify advisories include content-type/header validation bypasses, request-body replacement during async validation and malformed-URL not-found handler authentication bypass. See GHSA-jx2c-rxcm-jvmq, GHSA-247c-9743-5963, GHSA-667r-xxjv-c9mm, GHSA-p68q-wchp-6fh7, GHSA-hwr6-493r-vm6h, GHSA-9q9j-q6p8-xq58 and GHSA-mrhx-c7xc-m3w5.
- Impact: API request parsing/validation and routing behavior may be exposed to known security defects. Do not release the current locked API dependency versions until the advisories are resolved and regression-tested.
- Remediation added on this audit branch: a dedicated CI job runs `pnpm audit --audit-level high` on pull requests and pushes; `.github/dependabot.yml` enables weekly npm-ecosystem dependency update PRs. This adds detection, not remediation.
- Verification: Main validation job passed in run 48493269448, but dependency-audit failed as expected. Run details: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48493269448. Update Fastify and Zod to patched compatible versions, regenerate `pnpm-lock.yaml`, then rerun the full CI and audit. Do not suppress these findings with an allowlist.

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

1. The dependency-audit job has now executed and failed (run 48493269448). Its logs identify 11 advisories (7 high, 3 moderate, 1 low), including vulnerable Fastify 5.4.0 and Zod 4.0.5. The main validation job in the same run passed. The dependencies and lockfile have not yet been remediated.
2. No live Neon production branch, deployment environment variables, OIDC tenant, S3 bucket, Redis service or production domain was inspected.
3. No authenticated browser session or production-like UI was available for end-to-end, accessibility, performance or penetration testing.
4. Dependency advisory status remains unassessed until the new CI audit job completes; no clean bill of health is claimed.
5. No production load test, backup/restore test, disaster-recovery test or live migration rollback test was performed.
6. No application architecture changes were made. This branch now contains the audit report, dependency-audit CI job and Dependabot configuration. Dependency remediation is still open; rate limiting, expanded OIDC lifecycle tests and runtime/browser checks also remain deferred to coordinated implementation or deployment verification.

## Recommended priority

1. Upgrade Fastify and Zod to patched compatible versions, regenerate the pnpm lockfile, and rerun audit and full CI.
2. Add shared request throttling with special handling for payment webhooks.
3. Add OIDC/session integration tests with generated keys and replay/refresh cases.
4. Verify storefront security headers and run automated/manual accessibility checks against a preview deployment.
5. Perform production-like Neon migration, restore and load tests before launch.

## Approval statement

This audit does not certify legal, security, accessibility, tax or production compliance. Findings are limited to the inspected repository snapshot and CI evidence. Production release approval remains conditional on the outstanding verification above.