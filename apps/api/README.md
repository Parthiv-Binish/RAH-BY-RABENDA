# Core API

The API is an implemented Fastify + TypeScript modular monolith. It is not a reserved scaffold.

## Implemented modules

- Identity verification and scoped authorization: OIDC/JWKS token validation, MFA-context enforcement, role/permission checks and audit support.
- Master data and public catalogue: departments, category/product discovery, product details and cursor pagination.
- Admin catalogue: product authoring, category/attribute management, maker-checker price approvals, CSV imports and signed media upload lifecycle.
- Customer commerce: cart, address book, checkout preflight, shipping quotes, idempotent order creation, order history, cancellations, return requests and issued invoice retrieval.
- Payments: provider-ready Razorpay adapters and webhook verification are present but routes remain disabled unless `PAYMENTS_ENABLED=true` with all required secrets.
- Inventory and operations: stock reservations, ledger, adjustments, transfers, cycle counts, procurement, goods receipts/QC, order management and manual shipment workflow.
- Customer support and privacy: support intake and staff queue, cookie consent, purpose-specific consent, privacy request intake and staff case management.
- Finance foundations: immutable invoice snapshots, return/refund links and balanced journal helper.
- Workers: reservation expiry, media cleanup and idempotency-record cleanup.

## Runtime and safety

- `GET /health/live` is the liveness endpoint; `GET /health/ready` checks database and Redis dependencies.
- Production configuration fails closed when database TLS, Redis or OIDC settings are absent.
- API authorization is enforced server-side; the storefront proxy does not replace API permission checks.
- Payment and courier integrations are intentionally not active. Manual shipping is supported only with an explicit server-side fee configuration; unset shipping fails closed.
- Database migrations and reference seeds live under `db/migrations` and `db/seeds`.

## Development

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm db:seed
pnpm --filter @rah/api dev
pnpm --filter @rah/api lint
pnpm --filter @rah/api typecheck
pnpm --filter @rah/api test
pnpm --filter @rah/api build
```

Use disposable PostgreSQL and synthetic data for local/CI validation. Never use production credentials or customer data in tests.

## Remaining integration gates

Production OIDC credentials and test identities, deployed API hosting, Redis, media storage credentials, least-privilege production database grants, backup/restore evidence and business-approved master/catalogue data are environment/operator requirements. Provider credentials and tax/legal decisions must not be fabricated in code.
