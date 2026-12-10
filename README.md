# RAH BY RABENDA

Project documentation and implementation for the RAH BY RABENDA digital commerce platform.

## Project progress dashboard

> **Snapshot date:** 10 December 2026. This dashboard is a manually maintained snapshot of the implementation roadmap, not a live CI integration. Update it whenever a workstream changes status. Percentages below count explicitly completed phase milestones, not lines of code or total effort.

### Overall snapshot

| Measure | Current status | Meaning |
|---|---:|---|
| Documented implementation phases | 33 / 33 | Phases 0–32 have status notes in the implementation roadmap. |
| Explicitly completed and CI-validated phase milestones | 9 / 33 (27%) | Phases 12, 13, 18–23 and 28 are described as implemented/verified in the roadmap. This is a phase-count metric, not a claim that 27% of all product work is finished. |
| Partially implemented / awaiting verification | 24 / 33 | Remaining phases have open implementation, integration, evidence or validation work. |
| Production release gates | 0 confirmed closed | The release checklist still records external and operational blockers; no production-readiness claim is made. |

### Workstream progress

| Workstream | Status | Completed evidence | Remaining work |
|---|---|---|---|
| Foundation and CI | 🟡 In progress | Workspace, API/storefront shells, shared contracts and CI workflow exist. | Verify current branch end-to-end; confirm frozen install, lint, typecheck, tests and production build on the same commit. |
| Identity and access | 🟡 In progress | OIDC verifier, scoped authorization, RBAC schema and tests documented. | Configure real production IdP, staff MFA and run live authorization/session tests. |
| Neon database | 🟡 In progress / externally blocked | Neon is the documented production target; pooled/direct connection strategy and operations guidance exist. | Business-owned Neon project, production roles/secrets, migration rehearsal and restore drill. |
| Catalogue and admin | 🟡 In progress | Catalogue APIs, maker-checker pricing, variants, attributes, CSV and media API foundations documented. | Finish admin authoring UI, media provider/CDN setup, image processing and end-to-end UAT. |
| Customer storefront | 🟡 In progress | Homepage, department/category listing and product detail foundations documented. | Search, wishlist, final brand assets, account integration and customer journey UAT. |
| Commerce and payments | 🟡 In progress | Cart/address/order APIs, idempotency, checkout preflight and payment resilience foundations documented. | Customer-facing checkout completion, refunds and provider-free E2E/UAT. Razorpay remains intentionally disabled. |
| Operations and inventory | 🟡 In progress | Stock ledger/reservations, worker and read-only staff queues/stock visibility documented. | Stock mutations, transfers, cycle counts, replenishment and operational write workflows. No courier integration. |
| Privacy and compliance | 🟡 In progress | Consent/privacy APIs, cookie banner, grievance intake and India compliance readiness documentation exist. | Preference UI, staff privacy case workflows, retention evidence, counsel-approved notices and legal/tax sign-off. |
| Finance | 🟡 In progress | Invoice/credit-note/returns/reconciliation schema and journal helper documented. | Accountant review, refunds/reconciliation workflows and finance UAT. |
| Release and security | 🔴 Blocked for production | Release checklist and deployment configuration documented. | Business-owned infrastructure, IdP, storage/CDN, India log archive/incident PoC, restore drill, independent security test, legal/tax approvals and UAT. |

### Phase completion chart

Each `█` represents one phase milestone explicitly described as implemented and CI-validated in the roadmap; `░` represents a phase not yet recorded as fully complete.

`Completed: 9 / 33 (27%)`

`█████████░░░░░░░░░░░░░░░░░░░░`

Completed phase milestones: **12, 13, 18, 19, 20, 21, 22, 23, 28**. See the [phase-by-phase implementation record](docs/production-blueprint/13-implementation/README.md) for the scope and caveats of every phase.

### Build and release status

| Gate | Status | Evidence / next action |
|---|---|---|
| Main-branch CI baseline | 🟡 Historical pass recorded | Re-run against the current integrated HEAD before release; a historical pass is not proof of current HEAD health. |
| Phase 66 catalogue editor fix | 🟡 Verification pending at last recorded check | Commit `3b978eeaaea817099263b381480b3e7d122affc8` on `phase-66-catalogue-product-editor`; [workflow run](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48491243282). Do not mark green until the run concludes successfully. |
| Full integrated lint/typecheck/tests/build | 🔴 Not yet evidenced on one current integrated commit | Run all required CI jobs after workstream integration. |
| Production deployment | 🔴 Blocked | Do not deploy until all release gates have reviewed evidence. |

### ETA and confidence

| Milestone | ETA | Confidence / dependency |
|---|---|---|
| Next verified green production build | **Pending current CI result and integration scope** | Re-estimate after the Phase 66 workflow and parallel-agent branch reports are available. |
| Full application implementation | **Not yet responsibly estimable** | Requires agent-by-agent scope/effort reports and integration findings; do not treat a 1–2 hour sprint target as a delivery commitment. |
| Production launch | **Blocked; no reliable date** | Depends on business-owned Neon provisioning, production IdP/secrets, storage/CDN, restore/security evidence, legal/tax approvals and UAT. |

**ETA update rule:** The lead must record the estimate date, remaining tasks, assumptions, external dependencies and confidence. Replace estimates with actual elapsed time as work completes. Never convert an unverified task into a completed percentage.

### Status definitions

- ✅ **Complete:** implementation exists and the stated tests/verification passed for the recorded commit.
- 🟡 **In progress:** some implementation exists, but work, integration, configuration or verification remains.
- 🔴 **Blocked:** cannot safely finish without an external decision, credential, approval or evidence.
- ⚪ **Not started:** no implementation evidence recorded.

---

## Workspace

- `apps/storefront` — Next.js customer storefront.
- `apps/api` — Fastify modular API and background worker entrypoints.
- `packages/contracts` — shared TypeScript API/domain contracts.
- `db/migrations` and `db/seeds` — checksum-tracked PostgreSQL migrations and reference seeds.
- `docs/production-blueprint` — business, architecture, data, UX, security and operational specifications.
- `docs/production-blueprint/13-implementation` — folder-by-folder implementation records.

## Database platform: Neon Postgres

Neon is the primary PostgreSQL platform. The API connects to the Neon pooled endpoint through the private server runtime; migrations and maintenance use the direct/unpooled endpoint. Supabase is not an application runtime or database dependency in this architecture. Redis remains a separate optional queue/cache dependency.

See [Neon operations](docs/production-blueprint/13-implementation/11-neon/README.md) for environment setup, branch strategy, migration safety, backups and release gates.

## Local development

Requirements: Node.js 22.13+ and pnpm 10.12.1.

1. Copy `.env.example` to root `.env`; keep all secrets local or in the deployment secret manager.
2. Set `DATABASE_URL` to a Neon pooled connection string for application traffic, `DATABASE_URL_UNPOOLED` to the direct connection string for migrations, and `DATABASE_SSL=true`. A local PostgreSQL URL may be used for development.
3. Run `pnpm install`.
4. Run `pnpm db:migrate` and `pnpm db:seed` against a disposable development branch first.
5. Run `pnpm dev` for storefront (port 3000) and API (port 4000).
6. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` before submitting changes.

The API readiness endpoint remains HTTP 503 until PostgreSQL and Redis/queue checks are connected. Protected customer/staff routes require a configured OIDC issuer, JWKS URL and audience. Payments are disabled by default (`PAYMENTS_ENABLED=false`) and no payment provider routes are mounted until the flag is explicitly enabled with all required secrets. Courier APIs are not used. Set `MANUAL_SHIPPING_FEE_MINOR` (paise) and optionally `MANUAL_SHIPPING_SERVICE_CODE` in the API secret store to enable a server-owned 30-minute flat-rate shipping quote; leaving the fee unset blocks checkout rather than silently offering free shipping.

## Useful commands

- `pnpm db:migrate` — apply new immutable SQL migrations using the direct database URL.
- `pnpm db:seed` — apply reference seeds once.
- `pnpm worker:expire-reservations` — release one batch of expired inventory reservations.

## Documentation

- [Production blueprint](docs/production-blueprint/README.md)
- [Implementation roadmap](docs/production-blueprint/13-implementation/README.md)
- [Privacy, consent and cookie requirements](docs/legal/PRIVACY-CONSENT-COOKIES.md)
- [India legal and regulatory compliance matrix](docs/legal/INDIA-COMPLIANCE-MATRIX.md)
- [Privacy/security implementation checklist](docs/legal/PRIVACY-SECURITY-IMPLEMENTATION.md)
- [Privacy and compliance release approval register](docs/legal/RELEASE-APPROVAL-REGISTER.md)

## Release and privacy principles

- No optional trackers before affirmative consent; reject optional remains available.
- Customer consent is purpose- and channel-specific, versioned and withdrawable.
- Never commit secrets, production PII or payment credentials.
- Use least privilege, server-side authorization, audit records, immutable financial snapshots and idempotent provider events.
- Publish privacy, cookie, terms, shipping, returns and grievance details only after placeholders are replaced and legal review is complete.
- GST, HSN/SAC, invoice and manual shipping policies require appropriate business/finance validation. Courier and Razorpay integrations are intentionally deferred.

> The policy pages in the current application are marked as drafts and contain placeholders. The implementation is not a claim of legal or regulatory compliance and must be reviewed against the actual production data flows and current Indian law before launch.

## Deployment configuration

- Render staging resources are defined in `render.yaml`; syncing can create billable services and must be reviewed before syncing.
- Vercel storefront configuration is in `apps/storefront/vercel.json`; set project Root Directory to `apps/storefront`.
- Configure `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) from the same Neon production branch in the API secret manager. Set `DATABASE_SSL=true`.
- Configure production OIDC, Redis/queue and provider secrets through protected environment settings, never Git.
- No production resources or custom domains have been provisioned.

## CI status

The consolidated platform foundation was merged after a successful GitHub Actions run: PostgreSQL migrations, reference seeds, lint, TypeScript typecheck, tests and production builds all passed. CI currently generates a pnpm lockfile artifact but the lockfile still needs to be committed before production release.
