# Phase 10 — Hardening, deployment and launch

<badge>Deployment scaffold — not production ready</badge>

## Implemented
- Render staging Blueprint for API, PostgreSQL, Redis-compatible Key Value and reservation-expiry cron job.
- Vercel storefront build configuration for the monorepo.
- Node.js and pnpm version conventions.
- Graceful Fastify shutdown and PostgreSQL/Redis lifecycle cleanup.
- API readiness checks for database and Redis connectivity.
- GitHub Actions PostgreSQL migration/seed, lint, typecheck, tests and build gates.
- Security reporting guidance.

## Deployment boundaries
- The Render Blueprint is staging-only and creates potentially billable resources if synced. Review plans and region before syncing.
- Production database remains the hardened VPS target from the architecture blueprint; do not replace it with staging Render Postgres.
- Vercel project Root Directory must be set to `apps/storefront`. Configure `API_BASE_URL` and `NEXT_PUBLIC_API_BASE_URL` in Vercel project environment settings.
- Configure Render `WEB_BASE_URL`, OIDC issuer/JWKS/audience and provider secrets through protected environment settings, never Git.
- Do not deploy public production traffic until legal placeholders are replaced and reviewed.

## Production go-live gates
- [ ] Domain, DNS, TLS, canonical URL, CORS and security headers verified.
- [ ] Identity provider configured; customer login, staff MFA, recovery, session revocation and role provisioning tested.
- [ ] Runtime and migration database roles separated; least privilege and RLS/authz negative tests pass.
- [ ] Payment provider test and live account approvals; webhook signature/replay/idempotency and settlement reconciliation tested.
- [ ] Inventory reservation concurrency, expiry, consume/release and warehouse reconciliation tested.
- [ ] GST/HSN/SAC, invoice sequence, credit notes, returns and refund policy approved by finance/CA.
- [ ] Courier serviceability, shipping rates, COD and RTO policies tested.
- [ ] Cookie scan confirms no optional tracker before consent; privacy/cookie/terms/shipping/returns/grievance notices approved.
- [ ] Indian privacy, consumer e-commerce, IT/security, messaging/DLT and retention obligations reviewed by qualified counsel.
- [ ] Backup/PITR, offsite copy, restore drill, RPO/RTO and incident runbooks verified.
- [ ] Dependency/SBOM/secret scan, SAST, DAST, penetration test and load/soak tests pass.
- [ ] Monitoring, alerting, on-call owners, rollback and support training complete.
- [ ] Business owner, product owner, finance and security sign off the release.

## Not done
No production infrastructure has been provisioned, no custom domain has been connected, no real credentials have been added, no live migration has been run, and no production deployment has been performed. This repository is not yet production-ready.
