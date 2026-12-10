# CI validation status

**Last verified feature commit:** `6527b56728fa603201a0aa0eea4a96d069f626ec` — manual shipment workspace.  
**Result:** successful full PostgreSQL-backed GitHub Actions run.

The workflow provisions PostgreSQL 17, applies migrations and reference seeds, verifies migration/seed idempotency and concurrent runners, then runs lint, TypeScript, tests, production dependency audit and the production build.

The customer-care/returns, manual-shipment and controlled-refund-approval feature commits passed these gates. Refund approval and provider processing remain separate; payment-provider execution is guarded by `PAYMENTS_ENABLED` and remains disabled in the connected production Vercel environment. A later documentation-only commit is undergoing the same validation separately; its build step was still running at the last status check. Do not treat a running workflow as a completed pass.

## Operational note

The CI database is disposable PostgreSQL 17. It is not the production Neon database. Production database migrations and live data operations remain subject to the release gates in [production readiness](../12-production-readiness/README.md).
