# CI validation status

**Latest verified main commit:** `971fda93e216d913cbb0bb0bf437b85589870a38` — customer tax invoice viewer.  
**Latest main CI run:** [48507542950](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48507542950)  
**Result:** successful.

The workflow provisions disposable PostgreSQL 17, applies migrations and reference seeds, verifies migration/seed idempotency and concurrent runners, then runs lint, TypeScript typecheck, tests, production dependency audit and the production build.

The following recent feature workstreams were merged after their branch CI passed: customer care and returns (#113), manual shipments (#114), controlled refund approval (#115) and customer tax invoice viewer (#116). The latest main-branch run above confirms the integrated main commit passed the full workflow. Intermediate main runs cancelled by newer pushes are not counted as failures or passes.

## Feature and safety gates

- Razorpay remains disabled unless explicitly configured and enabled; no live payment processing is claimed.
- Courier integration is intentionally out of scope; shipment operations are manual.
- CI uses disposable PostgreSQL. It does not prove production Neon readiness, real OIDC/MFA, live API hosting, customer catalogue data, backup recovery or legal/tax approval.
- Browser-level end-to-end, accessibility and authenticated staff/customer UAT remain release verification tasks.

## Operational note

The CI database is disposable PostgreSQL 17. It is not the production Neon database. Production database migrations and live data operations remain subject to the release gates in [production readiness](../12-production-readiness/README.md).
