# Implementation workspace

Implementation is tracked separately from the production blueprint. Each phase must produce code, tests, operational evidence and updated documentation before moving to the next phase.

## Folder order
1. `00-foundation` — repository standards, environment boundaries and architecture decisions.
2. `01-identity-access` — authentication, staff MFA, RBAC, session controls and audit.
3. `02-master-data` — controlled masters and admin governance.
4. `03-catalogue` — products, categories, attributes, variants and media.
5. `04-storefront` — discovery, PDP, cart, customer account and CMS.
6. `05-commerce` — checkout, pricing, inventory reservations, payment and orders.
7. `06-operations` — procurement, warehouse, POS and fulfilment.
8. `07-crm-marketing` — consent-aware CRM, support and campaigns.
9. `08-finance` — returns, refunds, reconciliation and reporting.
10. `09-launch` — hardening, migration, UAT, recovery and launch.

## Rules
- Work on a feature branch; never push unfinished work directly to `main`.
- Keep each folder independently documented with scope, dependencies, acceptance tests and owner.
- Add migrations and RLS/authz tests with every database feature.
- No real secrets, production PII or live payment credentials in Git.
- Do not claim legal compliance until the actual implementation and notices are reviewed and tested.
- Keep unresolved provider, legal and commercial decisions documented; use safe disabled defaults.

## Current phase status
- Phase 0 discovery: existing blueprint reviewed; owner-specific commercial decisions remain open.
- Phase 1 foundation: workspace scaffold and initial CI validated; refreshed toolchain validation pending.
- Phase 2 identity/access: identity/RBAC/audit/consent schema, OIDC verifier, scoped authorization and tests implemented; provider configuration and live DB integration pending.
- Phase 3 master data: schema, seeds, audited department endpoints and migration/seed runners implemented; PostgreSQL integration testing and postal dataset import pending.
- Phases 4–9: not started.
