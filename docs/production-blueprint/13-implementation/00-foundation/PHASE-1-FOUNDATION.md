# Phase 1 — Repository and application foundation

**Status:** In progress  
**Branch:** `build/phase-1-foundation`  
**Scope:** Establish safe repository conventions and prepare the application workspace. No customer data or live payment processing is in scope.

## Deliverables
- [x] Feature branch created from `main`.
- [x] Root ignore rules for secrets, dependencies and build output.
- [x] Environment-variable template containing placeholders only.
- [x] Implementation folder map and phase tracking.
- [ ] Confirm supported Node.js and package-manager versions.
- [ ] Add workspace manifests and application packages.
- [ ] Add CI checks (format, lint, typecheck, unit tests, secret scan).
- [ ] Add application health endpoints and structured logging.
- [ ] Add environment-specific configuration validation.
- [ ] Confirm architecture decisions and deployment ownership.

## Security constraints
- Secrets must be injected through the deployment secret manager.
- Production database and Redis must not be publicly exposed.
- No production PII may be copied into development or test environments.
- Database migrations must be reviewed and reversible where practical.
- Privileged access must use MFA and least privilege.

## Exit criteria
The repository has reproducible local setup, passing CI, isolated environment configuration, a minimal web/API health check, documented deployment ownership and no leaked secrets. Identity, payments and customer-facing data collection remain blocked until their own design and test gates are met.

## Next folder
`01-identity-access` begins only after foundation exit criteria and identity-provider decisions are approved.
