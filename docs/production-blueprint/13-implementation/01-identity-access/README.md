# Phase 2 — Identity and access foundation

## Implemented
- PostgreSQL schema for application identities, staff profiles, roles, permissions, scoped role grants, append-only audit records and append-only consent evidence.
- Row-level security enabled with default-deny browser access; public/anon/authenticated grants are revoked where those roles exist.
- API-side permission evaluator supports global, store and warehouse scope and expiry checks.
- Bounded PostgreSQL connection-pool factory with TLS certificate validation when database SSL is enabled.

## Not yet wired
- No identity provider or login/signup flow is configured. Do not implement password storage or OTP delivery in this application until provider decisions and account configuration are available.
- The database pool is not yet connected to the API lifecycle/readiness probe.
- RBAC grants are not yet loaded from the database or enforced by route pre-handlers.
- Staff MFA, session revocation, recovery and privileged-action approval workflows remain pending.
- Consent capture/review/withdrawal APIs and retention/deletion automation remain pending.

## Security invariants
1. Authentication proves subject identity; it does not grant application permissions.
2. Authorization is resolved from server-owned role/permission records, never user-editable profile metadata.
3. Every store/warehouse operation checks the matching scope server-side.
4. Customer access is owner-scoped; staff access is role and scope scoped.
5. Audit and consent events are append-only; corrections are compensating events, not edits.
6. Never expose the database owner/service credentials to browser code.

## Next
Wire DB readiness and migration execution, then implement verified OIDC/JWKS token validation and database-backed route guards. Add negative tests for cross-customer and cross-store access before exposing customer or staff endpoints.
