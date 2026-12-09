# Phase 2 — Identity and access foundation

## Implemented
- PostgreSQL schema for application identities, staff profiles, roles, permissions, scoped role grants, append-only audit records and append-only consent evidence.
- Row-level security enabled with default-deny browser access; public/anon/authenticated grants are revoked where those roles exist.
- API-side permission evaluator supports global, store and warehouse scope and expiry checks.
- OIDC/JWKS JWT verification validates issuer, audience, allowed signing algorithms and token expiry.
- Verified identity captures the standard `amr` and `acr` authentication-context claims.
- Privileged staff route guards require `amr` to contain `mfa` in addition to the database-backed scoped permission.
- Bounded PostgreSQL connection-pool factory with TLS certificate validation when database SSL is enabled.

## Not yet wired
- No identity provider or login/signup flow is configured. Do not implement password storage or OTP delivery in this application until provider decisions and account configuration are available.
- Customer/staff account provisioning, role assignment UI, session revocation and recovery flows remain pending.
- The selected identity provider must emit a verified `amr: ["mfa"]` claim for staff/admin sessions; test the actual provider's claim mapping before enabling staff access.
- High-value refund dual control and separation-of-duties workflows remain pending.

## Security invariants
1. Authentication proves subject identity; it does not grant application permissions.
2. Authorization is resolved from server-owned role/permission records, never user-editable profile metadata.
3. Every store/warehouse operation checks the matching scope server-side.
4. Customer access is owner-scoped; staff access is role and scope scoped.
5. Staff/admin operations require a verified MFA context claim.
6. Audit and consent events are append-only; corrections are compensating events, not edits.
7. Never expose the database owner/service credentials to browser code.

## Next
Configure an OIDC provider and provision test customer/staff accounts; add account recovery, session revocation, customer-owner negative tests, cross-store authorization tests and privileged-action approvals.
