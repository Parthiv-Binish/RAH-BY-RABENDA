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

### AUD-01 — Content Security Policy is explicitly disabled
- Severity: Medium (defence-in-depth)
- File: apps/api/src/app.ts
- Evidence: Helmet is registered with contentSecurityPolicy: false.
- Impact: API responses do not receive a CSP from Helmet. CSP is primarily a browser document control, so this is not proof of an exploitable XSS path; the storefront document response headers must be reviewed separately.
- Recommended fix: Define a deliberate CSP for the storefront in the Next.js response/header layer. Keep API security headers appropriate to API response types. Test Next.js scripts, image hosts and media requirements before enforcement.
- Verification: Inspect deployed response headers and run browser CSP report-only tests before enforcement.

### AUD-02 — No application-level request throttling is visible in the API foundation
- Severity: Medium (abuse/availability risk)
- Files: apps/api/package.json, apps/api/src/app.ts
- Evidence: API dependencies do not include a Fastify rate-limit plugin, and buildApp does not register a global limiter. Reviewed consent and privacy-request routes also have no route-level throttle.
- Impact: Repeated requests to consent, privacy-request and commerce endpoints may consume database/API capacity. Infrastructure-level throttling may exist outside this repository; it was not verifiable here.
- Recommended fix: Coordinate a shared, Redis-backed rate-limit policy with the lead. Apply stricter limits to login/session-adjacent flows, privacy request creation and checkout; do not drop verified provider retries.
- Verification: Load-test limits across multiple API instances and verify 429 responses and Retry-After.

### AUD-03 — Dependency vulnerability scanning is absent from the checked-in CI workflow
- Severity: Medium (supply-chain visibility)
- Files: .github/workflows/ci.yml, package.json, pnpm-lock.yaml
- Evidence: CI installs with frozen lockfile, then migrates, lints, typechecks, tests and builds. No pnpm audit, OSV scan, Dependabot configuration or equivalent dependency scan appears in the workflow/repository paths reviewed.
- Impact: A green CI run does not establish that the dependency graph has no known vulnerabilities.
- Recommended fix: Add scheduled and PR-triggered lockfile scanning (OSV or pnpm audit) with documented severity policy; enable Dependabot/Renovate updates and review transitive dependencies.
- Verification: Run the scan against the current lockfile and triage actual advisories before changing versions.

### AUD-04 — Authentication integration tests do not exercise a complete signed-token lifecycle
- Severity: Medium (coverage gap)
- Files: apps/api/src/modules/access/guards.test.ts, apps/api/src/modules/identity/oidc.ts, apps/storefront/src/lib/auth.ts, apps/storefront/src/app/api/auth/callback/route.ts
- Evidence: Checked-in API guard tests cover missing bearer token and unconfigured OIDC. Test inventory does not show a complete integration suite for valid/invalid JWT signatures, issuer/audience/expiry, nonce/state replay, refresh-token rotation, logout, or MFA claim enforcement across the browser/API boundary.
- Impact: Important authentication and authorization regressions may pass unit-level checks.
- Recommended fix: Add isolated tests using generated signing keys and a mocked OIDC provider. Cover issuer/audience mismatch, expired tokens, nonce/state mismatch, missing MFA, refresh failure/rotation and customer-vs-staff identity separation.
- Verification: Run without external identity-provider credentials and include negative cases for every protected route family.

### AUD-05 — Storefront security headers and accessibility need deployment-level verification
- Severity: Low/Medium (unverified hardening/UX risk)
- Files: apps/storefront/src/app/layout.tsx, storefront app routes and global styles
- Evidence: Root layout defines metadata and language but does not itself configure response security headers. Static source review cannot establish final headers added by hosting, nor keyboard/screen-reader behavior in a real browser.
- Recommended fix: Verify CSP, HSTS, Referrer-Policy, Permissions-Policy, frame protection and cache behavior on deployed storefront and API origins. Run axe-core/WCAG checks plus keyboard-only and screen-reader smoke tests on home, collection, product, cart, checkout and admin flows.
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

1. No local execution environment was available through the repository connector, so I did not independently rerun pnpm commands. CI results above are GitHub-hosted run evidence.
2. No live Neon production branch, deployment environment variables, OIDC tenant, S3 bucket, Redis service or production domain was inspected.
3. No authenticated browser session or production-like UI was available for end-to-end, accessibility, performance or penetration testing.
4. No dependency advisory result was retrieved; dependency risk remains unassessed, not clean.
5. No production load test, backup/restore test, disaster-recovery test or live migration rollback test was performed.
6. No architecture changes or application-code fixes were made in this audit branch; this branch contains only this audit report to avoid overlapping the lead and specialist workstreams.

## Recommended priority

1. Add dependency scanning and triage the current lockfile.
2. Add shared request throttling with special handling for payment webhooks.
3. Add OIDC/session integration tests with generated keys and replay/refresh cases.
4. Verify storefront security headers and run automated/manual accessibility checks against a preview deployment.
5. Perform production-like Neon migration, restore and load tests before launch.

## Approval statement

This audit does not certify legal, security, accessibility, tax or production compliance. Findings are limited to the inspected repository snapshot and CI evidence. Production release approval remains conditional on the outstanding verification above.