# RAH BY RABENDA

Project documentation and implementation for the RAH BY RABENDA digital commerce platform.

## Workspace

- `apps/storefront` — Next.js customer storefront.
- `apps/api` — Fastify modular API and background worker entrypoints.
- `packages/contracts` — shared TypeScript API/domain contracts.
- `db/migrations` and `db/seeds` — checksum-tracked PostgreSQL migrations and reference seeds.
- `docs/production-blueprint` — business, architecture, data, UX, security and operational specifications.
- `docs/production-blueprint/13-implementation` — folder-by-folder implementation records.

## Local development

Requirements: Node.js 22.13+ and pnpm 10.12.1.

1. Copy `.env.example` to root `.env`; keep all secrets local or in the deployment secret manager.
2. Set up a private PostgreSQL database and set `DATABASE_URL`; production requires TLS.
3. Run `pnpm install`.
4. Run `pnpm db:migrate` and `pnpm db:seed` against a disposable development database.
5. Run `pnpm dev` for storefront (port 3000) and API (port 4000).
6. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` before submitting changes.

The API readiness endpoint remains HTTP 503 until PostgreSQL and Redis/queue checks are connected. Protected customer/staff routes require a configured OIDC issuer, JWKS URL and audience. No live payment credentials are required for local development.

## Useful commands

- `pnpm db:migrate` — apply new immutable SQL migrations.
- `pnpm db:seed` — apply reference seeds once.
- `pnpm worker:expire-reservations` — release one batch of expired inventory reservations.

## Documentation

- [Production blueprint](docs/production-blueprint/README.md)
- [Implementation roadmap](docs/production-blueprint/13-implementation/README.md)
- [Privacy, consent and cookie requirements](docs/legal/PRIVACY-CONSENT-COOKIES.md)
- [India legal and regulatory compliance matrix](docs/legal/INDIA-COMPLIANCE-MATRIX.md)
- [Privacy/security implementation checklist](docs/legal/PRIVACY-SECURITY-IMPLEMENTATION.md)

## Release and privacy principles

- No optional trackers before affirmative consent; reject optional remains available.
- Customer consent is purpose- and channel-specific, versioned and withdrawable.
- Never commit secrets, production PII or payment credentials.
- Use least privilege, server-side authorization, audit records, immutable financial snapshots and idempotent provider events.
- Publish privacy, cookie, terms, shipping, returns and grievance details only after placeholders are replaced and legal review is complete.
- GST, HSN/SAC, invoice, courier and payment policies require appropriate business/finance validation.

> The policy pages in the current application are marked as drafts and contain placeholders. The implementation is not a claim of legal or regulatory compliance and must be reviewed against the actual production data flows and current Indian law before launch.


## Deployment configuration

- Render staging resources are defined in `render.yaml`; syncing can create billable services and must be reviewed before approval.
- Vercel storefront configuration is in `apps/storefront/vercel.json`; set project Root Directory to `apps/storefront`.
- Production PostgreSQL remains a hardened VPS target; the Render database is staging only.
- No production resources or custom domains have been provisioned.


## CI status

The consolidated platform foundation was merged after a successful GitHub Actions run: PostgreSQL 17 migrations, reference seeds, lint, TypeScript typecheck, tests and production builds all passed. CI currently generates a pnpm lockfile artifact but the lockfile still needs to be committed before production release.
