# Workspace implementation record

## Implemented in this branch
- pnpm workspace layout with storefront, API and shared contracts packages.
- Root scripts for development, build, lint, typecheck and tests.
- Next.js storefront shell with an initial responsive editorial home page.
- Fastify API with liveness/readiness routes, strict CORS origin, request size limit, redacted logs and safe error responses.
- Shared API error, health, pagination and integer-minor-unit money contracts.
- Baseline security headers and no-index default while the product is under development.

## Explicitly not complete
- No lockfile has been generated in this remote-only change workflow.
- No local install, build, lint, typecheck or test has been executed.
- Database, migrations, auth, RLS, catalogue data, payment, shipping and deployment are not wired.
- The storefront has no real product imagery or final approved brand assets.

## Verification required on a runner
1. Install pnpm 10.12.1 and Node.js 22+.
2. Run pnpm install --lockfile-only, then pnpm install --frozen-lockfile after reviewing the lockfile.
3. Run pnpm lint, pnpm typecheck, pnpm test and pnpm build.
4. Fix all issues and commit the lockfile before merging.

## Follow-up
Add a proper design-token/component system, then identity and access foundations. Do not treat the current readiness endpoint as production-ready until dependency probes are wired.
