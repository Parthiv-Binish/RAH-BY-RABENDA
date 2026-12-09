# RAH BY RABENDA

Project documentation and implementation requirements for the RAH BY RABENDA digital experience.

## Repository status

The repository contains a production blueprint and an actively developed pnpm workspace. The current foundation branch establishes the storefront, API, shared contracts and CI baseline. Features are delivered in small folders and phases; a folder is not considered complete until implementation and tests exist.

## Workspace

- `apps/storefront` — Next.js customer storefront.
- `apps/api` — Fastify modular API.
- `packages/contracts` — shared TypeScript API and domain contracts.
- `docs/production-blueprint` — business, architecture, data, UX, security and operational specifications.
- `docs/production-blueprint/13-implementation` — phase-by-phase engineering implementation record.

## Local development

Requirements: Node.js 22+, pnpm 10.12.1.

1. Copy `.env.example` to `.env` and fill only the values required for the feature being run.
2. Run `pnpm install`.
3. Run `pnpm dev` to start the storefront on port 3000 and API on port 4000.
4. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` before submitting changes.

The database and queue are not wired yet. The API readiness endpoint intentionally returns 503 until its required infrastructure dependencies are implemented.

## Documentation

- [Production blueprint](docs/production-blueprint/README.md)
- [Implementation roadmap](docs/production-blueprint/13-implementation/README.md)
- [Phase 1 foundation record](docs/production-blueprint/13-implementation/00-foundation/PHASE-1-FOUNDATION.md)
- [Workspace implementation record](docs/production-blueprint/13-implementation/00-foundation/WORKSPACE-IMPLEMENTATION.md)
- [Privacy, consent and cookie requirements](docs/legal/PRIVACY-CONSENT-COOKIES.md)
- [India legal and regulatory compliance matrix](docs/legal/INDIA-COMPLIANCE-MATRIX.md)
- [Privacy and security implementation checklist](docs/legal/PRIVACY-SECURITY-IMPLEMENTATION.md)

## Non-negotiable product requirements

1. Privacy by design and data minimisation.
2. Clear, purpose-specific consent where consent is the legal basis; no pre-ticked optional consent.
3. Reject optional cookies and trackers by default until valid consent is obtained.
4. A persistent way to review and withdraw consent.
5. Publish accurate privacy, terms, shipping/returns and grievance information before launch.
6. Security controls, incident response, retention/deletion schedules and auditable access.
7. Re-check applicable Indian laws, commencement dates, platform rules and vendor contracts before production launch.

> These documents are engineering/product requirements and draft templates, not legal advice or a claim of legal compliance. Replace placeholders with verified business details and have Indian counsel review customer-facing notices.
