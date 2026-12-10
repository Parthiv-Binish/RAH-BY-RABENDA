# CI validation status

**Latest verified main commit:** `6c0ba78498148e9cf4f59a720a30af7fdb431e5b`.  
**Result:** PASS — full PostgreSQL-backed GitHub Actions workflow `48525638163` completed successfully on 2026-12-10. The later merge commit `dcd78e8f1b765097431d3e22503c67e09a241737` is awaiting its post-merge CI run.

[View latest main CI run](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48525638163)

The workflow provisions PostgreSQL 17, applies all migrations and reference seeds, verifies migration/seed idempotency and concurrent runners, then runs lint, TypeScript, tests, production dependency audit and the production build.

## Recent merged feature verification

- PR #119 — admin product media upload, safe preview URLs and alt-text management: CI passed.
- PR #120 — configurable inventory replenishment policies and alerts: CI passed.
- PR #121 — privacy erasure dry-run previews: CI passed.
- PR #122 — restricted audit history viewer: CI passed.
- PR #126 — CRM campaign draft and maker-checker approval workflow: CI passed.
- PR #127 — POS terminal/session controls and cash variance review: CI passed; merged as main commit `7b2d18ba`.
- PR #129 — read-only finance dashboard, journal register and reconciliation history: full CI passed.
- PR #130 — active customer segment selector for campaign authoring: full CI passed.
- PR #131 — consent-aware aggregate campaign audience preview: full CI passed.
- PR #132 — customer-selected partial return quantities with active-return accounting: full CI passed.
- PR #133 — maker-checker credit-note draft, rejection and issuance workflow: full CI passed on the feature branch before merge.

The India postal master-data importer (PR #123) also passes CI, but remains a draft because the data.gov.in API key and staging data reconciliation are unavailable. No postal dataset has been imported.

Razorpay and courier integrations remain disabled. CRM provider delivery and POS tender processing are not enabled by these code changes. Credit-note issuance requires finance-entered tax components and accountant review; line-level HSN/SAC allocation remains open.

## Operational note

The CI database is disposable PostgreSQL 17. It is not the production Neon database. A successful CI run proves the tested commit builds and passes the configured checks; it does not prove production deployment, production database privileges, identity configuration, live catalogue data, backups/restores, legal compliance or launch readiness.

Production database migrations and live data operations remain subject to the release gates in [production readiness](../12-production-readiness/README.md).
