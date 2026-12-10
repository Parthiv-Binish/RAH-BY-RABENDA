# Phase 34 — VPS deployment packaging

## Scope
Prepare a repeatable self-hosted deployment without provisioning a server, purchasing hosting, changing production DNS, or enabling payment processing.

## Delivered
- Root multi-target Dockerfile for the Fastify API and Next.js storefront; runtime stages install production dependencies only and run as the unprivileged Node user.
- Compose topology with private API/storefront/Redis network, persistent Redis volume, one-shot checksum-verified Neon migration and seed job, health-gated startup, and Caddy HTTPS ingress.
- Least-privilege environment mapping: only the migration job receives the direct Neon URL; the API receives only the pooled runtime URL; the storefront receives only OIDC client/session secrets; Caddy receives only the domain.
- API port is not published on the host; Caddy exposes only TCP 80/443 and optional UDP 443.
- Production API-origin resolver allows HTTPS endpoints and the single private Docker service origin `http://api:4000`; arbitrary clear-text production HTTP origins fail closed.
- Database environment validation no longer requires the direct migration credential in the long-running API process; migration connection selection still rejects a Neon pooler endpoint.
- Secret-free `.env.vps.example`, worker crontab sample, and operator runbook covering host firewall, TLS, Neon pooled/direct URLs, OIDC, backups, restore, updates and rollback.
- Container workflow builds both targets and validates Compose configuration.

## Verification
- Application CI: run [48540265861](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48540265861) passed migrations, seeds, idempotency/concurrency checks, lint, typecheck, tests, production dependency audit and build.
- Container CI: run [48540266004](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48540266004) passed production-only API/storefront image builds, compiled migration/seed execution against disposable PostgreSQL, API/storefront runtime smoke tests and Compose validation.
- Pull request: [#138](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/138).

## Explicitly not completed
- No VPS has been selected, provisioned or connected.
- No domain/DNS, firewall, provider account or production TLS certificate has been configured.
- Neon production credentials, restore rehearsal, OIDC tenant/client, staff/customer role provisioning, S3 media configuration, approved shipping/GST values, catalogue data and UAT are external release gates.
- `PAYMENTS_ENABLED=false`; Razorpay remains a later integration step. Courier integration is out of scope.

## Acceptance
The source tree can build the API and storefront images and the Compose topology parses in CI. A real deployment remains unverified until an owner supplies the hosting/domain and protected provider configuration, then completes the runbook and evidence-based go/no-go review.
