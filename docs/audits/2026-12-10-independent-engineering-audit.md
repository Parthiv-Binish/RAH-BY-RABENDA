# Independent Engineering Audit — 2026-12-10

## Scope and evidence

Repository: Parthiv-Binish/RAH-BY-RABENDA
Audited base: main
Base commit: f5193f7f797a8398354e9717b4fb94fc6acbc5dd (initial audit baseline)
Audit evidence branch: audit/independent-security-quality-review
Remediation PR: #88

This is a repository-level static review plus verification of GitHub Actions and deployment evidence. At the time of the initial static audit, no production credentials, live customer data or production database were accessed. Subsequent lead verification on 10 December 2026 used read-only Neon queries to confirm migration/seed ledgers and aggregate schema/role counts; no credentials were exposed, no customer PII was read, and no production data was modified. Findings distinguish confirmed code/configuration facts from risks requiring runtime or deployment validation.

## CI and build verification

The latest successful full GitHub Actions run inspected for main was run 48500971418 on commit 6a67d0f8c7b86d8a6c62e1e2b79d3b18e3bcefa1:
- Conclusion: SUCCESS
- Install dependencies: success
- Apply database migrations: success
- Apply reference data seeds: success
- Lint: success
- Typecheck: success
- Tests: success
- Production build: success

Run: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418

A separate run on branch build/phase-65-inventory-visibility (run 48414644495) failed. It is not the latest main run and must not be reported as a current main-branch CI failure. Its job logs were not used to infer a defect in main.

CI uses PostgreSQL 17 service, frozen pnpm lockfile, migrations and seeds before quality checks. This is a useful baseline. It does not by itself prove production Neon configuration, production secrets, or production deployment health.


### Production verification update — 10 December 2026
- Neon production project: read-only verification found 28 applied migrations, 15 applied seed batches, 107 public application tables, 13 roles, 58 permissions and 4 departments.
- The warehouse manager has distinct `inventory.count.create`, `inventory.count.submit` and `inventory.count.approve` grants. A follow-up authorization PR (#80) added regression tests preventing `inventory.read` alone from creating or submitting counts.
- The production Vercel deployment `dpl_DHisx9AvGiF2wgGyx8EGUTPTS4jk` reached READY after running migrations and seeds. No public HTTP smoke test or production API runtime test has been verified.
- The connected Render workspace has no RAH API/worker services. Its blueprint plan is blocked by missing payment information. Production Redis, OIDC, media-storage and API-origin settings remain outstanding.
- A separate Neon `staging` branch (`br-divine-sea-bi8iuwws`) was created from the production schema/seed baseline. Read-only verification confirmed 28 migrations, 15 seed batches and 107 public tables; no customer records were present. Vercel Preview/Development `DATABASE_URL` now uses the `rah_app_runtime` pooled role on staging, and `DATABASE_URL_UNPOOLED` uses the direct owner connection on staging. Production variables remain on the production branch.
- The `rah_app_runtime` role has USAGE and DML access in `public`, no membership in `neondb_owner`, and no USAGE on `app_private`. Neon Auth's default email/password sign-up and localhost access are disabled; trusted origins remain empty pending an approved OIDC provider and production origin.
- Production business/reference data is not ready: 0 states, districts, postal codes and post offices; 0 categories, products, tax categories and warehouses. The manual shipping fee is not configured. Tax and shipping must be approved and populated before checkout can be enabled.
- The Neon project remains on a low-retention configuration (6-hour history retention); production backup/restore objectives and a restore drill remain unapproved/unverified.
- Vercel's free deployment quota was exhausted during the checkout PR activity: deployment attempts returned `api-deployments-free-per-day` (>100 deployments in 24 hours). The last successful production deployment remains READY at `dpl_DHisx9AvGiF2wgGyx8EGUTPTS4jk`; further Vercel deployments require quota reset or an eligible plan upgrade.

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

### AUD-03 — Dependency advisories remediated; continuous audit retained
- Severity: Resolved at the verified dependency snapshot (future advisories remain possible)
- Files: apps/api/package.json, pnpm-lock.yaml, .github/workflows/ci.yml
- Evidence: The original dependency audit in run 48493269448 reported 11 advisories (7 high, 3 moderate, 1 low), including Fastify `5.4.0` and Zod `4.0.5`. PR #89 upgraded Fastify/Zod and added the production audit gate; the subsequent Dependabot production group PR #95 upgraded Fastify to `5.12.8`, Zod to `4.6.7` and other production dependencies. The resulting full production audit reported `No known vulnerabilities found` in CI run 48500171290.
- Impact: The original request-validation, header-validation and routing risks were addressed by the patched dependency set. This is a point-in-time dependency audit, not a guarantee against future advisories.
- Remediation: PR #95 is merged. Weekly npm Dependabot updates are enabled and CI runs `pnpm audit --audit-level=high` plus a residual production advisory report. The integrated main run 48500669396 passed the audit and residual-report steps.
- Verification: Original findings: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48493269448. Patched dependency audit: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500171290. Integrated main CI: https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500669396. No allowlists or suppressions were added.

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

1. Original audit run 48493269448 identified 7 high, 3 moderate and 1 low advisory. PR #89 updates Fastify/Zod and the lockfile and adds a high-severity audit gate; final CI and residual moderate/low review remain pending.
2. Read-only Neon verification confirmed migration/seed ledgers, aggregate schema/role counts and least-privilege role grants. Production Render API/worker services and Redis remain unprovisioned (blueprint plan blocked by missing payment information); external OIDC issuer/client credentials, S3-compatible media bucket, API_BASE_URL and manual shipping fee remain unconfigured. The Vercel project has a READY build but its live flag remains false and no public HTTP smoke test/custom domain is verified.
3. No authenticated browser session or production-like UI was available for end-to-end, accessibility, performance or penetration testing.
4. The full dependency graph and production dependency audit returned no known advisories in CI. This is a point-in-time result, not a permanent clean bill of health; weekly Dependabot and the CI audit gate must remain enabled.
5. No production load test, backup/restore test, disaster-recovery test or live migration rollback test was performed.
6. No legal, tax or privacy-counsel approval is inferred from this technical audit. Rate limiting, expanded OIDC lifecycle tests and runtime/browser checks remain deferred to coordinated implementation or deployment verification.

## Recommended priority

1. Keep the production dependency audit gate and weekly Dependabot updates active; review every future production dependency update.
2. Add shared request throttling with special handling for payment webhooks.
3. Add OIDC/session integration tests with generated keys and replay/refresh cases.
4. Verify storefront security headers and run automated/manual accessibility checks against a preview deployment.
5. Perform production-like Neon migration, restore and load tests before launch.

## Approval statement

This audit does not certify legal, security, accessibility, tax or production compliance. Findings are limited to the inspected repository snapshot and CI evidence. Production release approval remains conditional on the outstanding verification above.