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
- Neon pooled/direct connection separation and TLS enforcement for production database connections.

## Deployment boundaries
- The Render Blueprint is staging-only and creates potentially billable resources if synced. Review plans and region before syncing.
- Neon is the primary PostgreSQL platform. API runtime uses the pooled endpoint; migration, backup and restore tooling uses the direct endpoint.
- Vercel project Root Directory must be set to `apps/storefront`. Configure `API_BASE_URL` and `NEXT_PUBLIC_API_BASE_URL` in Vercel project environment settings.
- Configure Render/API `WEB_BASE_URL`, Neon URLs, TLS, OIDC issuer/JWKS/audience and provider secrets through protected environment settings, never Git.
- Do not deploy public production traffic until legal placeholders are replaced and reviewed.

## Production go-live gates
- [ ] Neon production project and protected production branch provisioned in an organization controlled by the business; region/data residency and contractual terms reviewed.
- [ ] Neon pooled `DATABASE_URL` and direct `DATABASE_URL_UNPOOLED` configured in API/migration secret stores; TLS certificate verification enabled; credentials least-privileged and rotated.
- [ ] Neon branch-per-environment workflow, migration rehearsal, restore/PITR retention and recovery drill verified; production branch protected.
- [ ] Runtime and migration database roles separated; least privilege and authorization negative tests pass.
- [ ] Domain, DNS, TLS, canonical URL, CORS and security headers verified.
- [ ] Identity provider configured; customer login, staff MFA, recovery, session revocation and role provisioning tested.
- [ ] Payment provider remains disabled; if/when activated later, test and live account approvals, webhook signature/replay/idempotency and settlement reconciliation are mandatory.
- [ ] Inventory reservation concurrency, expiry, consume/release and warehouse reconciliation tested.
- [ ] GST/HSN/SAC, invoice sequence, credit notes, returns and refund policy approved by finance/CA.
- [ ] No courier integration in this release. Business-approved manual shipping fee and shipping/tax disclosure are configured and verified; carrier serviceability, tracking, COD and RTO remain out of scope.
- [ ] Cookie scan confirms no optional tracker before consent; privacy/cookie/terms/shipping/returns/grievance notices approved.
- [ ] Indian privacy, consumer e-commerce, IT/security, messaging/DLT and retention obligations reviewed by qualified counsel.
- [ ] Backup/PITR, offsite copy, restore drill, RPO/RTO and incident runbooks verified.
- [ ] Dependency/SBOM/secret scan, SAST, DAST, penetration test and load/soak tests pass.
- [ ] Monitoring, alerting, on-call owners, rollback and support training complete.
- [ ] Business owner, product owner, finance and security sign off the release.

## Explicitly deferred integrations
- Razorpay: API endpoints are not mounted while `PAYMENTS_ENABLED=false`; credentials are not required for current release scope.
- Courier: no carrier API or shipment-booking integration is enabled. Shipping uses a server-side flat fee only when `MANUAL_SHIPPING_FEE_MINOR` is explicitly configured; otherwise checkout is blocked.

## Not done
No production infrastructure has been provisioned, no custom domain has been connected, no real credentials have been added, no live migration has been run, and no production deployment has been performed. This repository is not yet production-ready.
