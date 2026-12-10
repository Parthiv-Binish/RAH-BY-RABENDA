# Neon Postgres operations

Neon is the primary managed PostgreSQL platform for RAH BY RABENDA. The application uses ordinary PostgreSQL through the existing `pg` driver; there is no Supabase client or browser-to-database access.

## Connection contract

| Variable | Purpose | Runtime |
| --- | --- | --- |
| `DATABASE_URL` | Neon pooled endpoint (PgBouncer) | API and background workers |
| `DATABASE_URL_UNPOOLED` | Neon direct endpoint (no `-pooler` hostname) | Migrations, backup/restore, maintenance |
| `DATABASE_SSL` | Must be `true` in production | API and migrations |

Keep both connection strings in the API secret manager only. Never use a connection string in `NEXT_PUBLIC_*`, browser bundles, logs or support tickets. Do not append query parameters that disable certificate verification. Production TLS uses certificate verification.

The migration runner prefers `DATABASE_URL_UNPOOLED` and rejects a Neon hostname containing `-pooler`. Local PostgreSQL development may use `DATABASE_URL` as the direct endpoint.

## Environments and branches

- Local development: isolated disposable Neon branch or local PostgreSQL.
- Pull request: short-lived Neon branch created from a sanitized staging baseline; apply the complete migration chain and run integration tests. Delete the branch after PR closure according to retention policy.
- Staging: persistent protected staging branch with synthetic/test data only.
- Production: protected production branch, restricted credentials, reviewed maintenance window and documented rollback/recovery owner.

Do not clone production customer data into developer or preview branches unless the business has approved a lawful, minimised and secured data-copy process. Prefer synthetic fixtures.

## Migration policy

1. Every schema change is a new immutable, numbered SQL migration under `db/migrations`.
2. Test migrations against a disposable branch with production-like schema and synthetic data.
3. Use direct/unpooled connections for migrations.
4. Review lock impact, table rewrites, indexes, backfills, constraints and rollback/forward-fix strategy.
5. Run CI migration, seed, lint, typecheck, tests and production build gates.
6. Apply to staging, run smoke tests, then schedule production migration with a tested recovery plan.
7. Never edit a migration already applied to a shared environment. The checksum ledger blocks changed applied migrations.

## Security baseline

- API server and workers only; no public SQL/Data API exposure.
- Separate application, migration and read-only reporting roles; do not run the application as the Neon owner role.
- Grant only required schema/table/sequence privileges; keep migration metadata in `app_private`.
- Restrict branch access and credentials; rotate credentials after staff/vendor changes and suspected exposure.
- Use TLS verification, secret manager storage, redacted logs, query timeouts and conservative connection pools.
- Keep customer data out of development branches and CI artifacts.
- Review Neon project region, contractual data processing terms, access logs, retention and backup settings before selecting production.

## Reliability, backup and operations

- Confirm the Neon plan's history/PITR window meets the approved RPO/RTO; do not assume a branch is an independent backup.
- Schedule encrypted off-platform logical backups using a direct connection and a dedicated least-privilege backup identity where required by policy.
- Perform restore drills into an isolated branch; verify row counts, financial/order invariants and application smoke tests.
- Alert on connection errors, saturation, query latency, storage growth, compute suspension/quota, migration failures and backup age.
- Document escalation, point-in-time restore, credential revocation, incident response and failback procedures.
- Validate quotas and plan limits against expected commerce traffic; test cold-start behavior and connection concurrency.

## Current integration status

- Application driver: existing `pg` package; no driver replacement needed.
- API runtime: pooled connection supported.
- Migration runner: direct connection preferred and pooled Neon host rejected.
- Production TLS: required by config validation.
- Neon project provisioning: blocked for the currently connected Neon organization because it is Vercel-managed. The existing project is archived and must not be reused as production. Provision a new business-owned Neon project/organization and add its pooled/direct URLs to protected environment settings.
- Supabase: no Supabase package or source references were found in the repository tree inspected during this change.
- Live database migration, branch provisioning, secrets, PITR, restore drill and production deployment: not performed.

## Release blockers

This document is an implementation contract, not proof of production readiness. Production remains blocked until the business-controlled Neon project, separate roles, environment secrets, migrations, backup/restore, security testing and legal/operational sign-offs are completed.

## Migration environment isolation

The migration and seed runners load only database-specific configuration. Production requires both the pooled `DATABASE_URL` and direct `DATABASE_URL_UNPOOLED` endpoints plus `DATABASE_SSL=true`; they do not require Redis, staff OIDC or storefront-origin settings. API runtime startup continues to enforce its separate production provider requirements.
