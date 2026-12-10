# RAH BY RABENDA

Project documentation and implementation for the RAH BY RABENDA digital commerce platform.

> **Current code verification (10 December 2026):** The latest `main` commit `971fda93e216d913cbb0bb0bf437b85589870a38` passed the full CI workflow [48507542950](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48507542950). The codebase includes the customer storefront, commerce APIs, admin catalogue, inventory/operations, customer care, privacy workflows and invoice viewer. This does **not** certify authenticated browser E2E, live provider integrations or production readiness. For current connected-environment blockers, use the [production-readiness evidence](docs/production-blueprint/13-implementation/12-production-readiness/README.md); it supersedes older infrastructure snapshots below.

## Project progress dashboard

> **Snapshot date:** 10 December 2026. This dashboard is a manually maintained snapshot of the implementation roadmap, not a live CI integration. Update it whenever a workstream changes status. Percentages below count explicitly completed phase milestones, not lines of code or total effort.

### Overall snapshot

| Measure | Current status | Meaning |
|---|---:|---|
| Documented implementation phases | 34 / 34 | Phases 0–33 have status notes in the implementation roadmap. |
| Explicitly completed and CI-validated phase milestones | Not expressed as a percentage | The roadmap phases are not a reliable proxy for total code completion; use the workstream evidence and latest CI run below. |
| Remaining verification | Tracked by workstream | Authenticated browser E2E, external provider configuration, business data and production evidence remain separate gates. |
| Production release gates | 0 confirmed closed | The release checklist still records external and operational blockers; no production-readiness claim is made. |

### Workstream progress

| Workstream | Status | Completed evidence | Remaining work |
|---|---|---|---|
| Foundation and CI | 🟢 Main CI verified | Main application commit `6a67d0f8c7b86d8a6c62e1e2b79d3b18e3bcefa1` passed frozen install, PostgreSQL migrations/seeds (including idempotent/concurrent reruns), lint, typecheck, tests, production dependency audit and build in [CI run 48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418). | Re-run after remaining integrations; add browser E2E, accessibility and deployed-environment verification. |
| Identity and access | 🟡 In progress | OIDC verifier, scoped authorization, RBAC schema and tests documented. | Configure real production IdP, staff MFA and run live authorization/session tests. |
| Neon database | 🟡 Schema baseline verified; production controls pending | 28 migrations and 15 seed runs are present in the connected environment. | See the latest [production-readiness evidence](docs/production-blueprint/13-implementation/12-production-readiness/README.md) for current ownership, grants, data and restore blockers. |
| Catalogue and admin | 🟢 Core and extended authoring merged | Product/variant editor, maker-checker pricing, category create/edit/archive, hierarchy validation, attribute definitions/assignment, CSV preview/import history, signed media upload and audited media metadata operations are merged (PRs #66 and #78). | Add media previews/audit-history UI, configure production object storage/CDN, provision staff roles/MFA and complete catalogue UAT. |
| Customer storefront | 🟡 Storefront deployed; customer journey code merged | Existing responsive storefront remains deployed at [rah-by-rabenda.vercel.app](https://rah-by-rabenda.vercel.app). PR [#102](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/102) adds customer sign-in entry, server cart sync, Indian address book, checkout, order history, cancellation/return requests and support centre. PR [#105](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/105) adds persisted idempotent order-request recovery after reload. Both PR CI runs [48501777427](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48501777427) and [48502465691](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48502465691) passed all checks including build. | Configure customer OIDC and API_BASE_URL, provision customer identities, import approved PIN/post-office data, activate tax policy/manual shipping, populate catalogue and run authenticated browser E2E/UAT. New code is merged but not deployed; Vercel rate limit remains. |
| Commerce and payments | 🟡 Checkout code merged; payment gate safely blocks live orders | Cart/address/order lifecycle, idempotent cart sync, saved-address management, server shipping quote/preflight, order history, cancellation/return requests, invoice API, support tickets and retry-safe order submission recovery are implemented. PR #110 ensures customer cart prices include only approved price records. PR #107 adds a server-side `PAYMENTS_ENABLED` gate: preflight reports `PAYMENT_PROVIDER_DISABLED` and order creation returns 503 before reservation/order writes while no provider is configured. Razorpay remains disabled and no COD/manual payment is invented. | Deploy/configure API service, customer OIDC and API_BASE_URL; import postal data, provision customers/catalogue stock, activate effective GST policy, approved manual shipping and a payment provider before accepting orders; complete authenticated checkout E2E. |
| Operations and inventory | 🟡 Workflow code present; production API/UAT pending | Stock ledger/reservations, adjustments, transfers, cycle counts, multi-SKU purchase orders, independent PO approval, partial goods receipts and QC handoff are implemented. PR #112 adds procurement/receipt forms; PR #113 adds staff support acknowledgement/replies/status, return decisions/receipt/inspection and cancellation decisions; PR #114 adds manual shipment creation and verified status events without courier integration; PR #115 adds refund approval and explicit provider processing with the `PAYMENTS_ENABLED` guard. CI [48505007622](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505007622) and [48505661612](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505661612) passed full migration, lint, typecheck, tests, audit and build. | Deploy API/workers, configure Redis-compatible queue/cache and staff identity/MFA, import approved supplier/catalogue data, provision warehouse roles and complete concurrency/load/UAT. Refunds remain provider-dependent. No courier integration. |
| Privacy and compliance | 🟡 Case workflow implemented; legal release gates remain | Cookie preferences, customer privacy-request intake/tracking, staff case queue, access auditing and India release approval register are implemented. PR #111 adds staff assignment, requester verification, audited status transitions and a permission-scoped staff directory. Erasure closure is blocked until a completed non-dry-run deletion job exists; no automatic deletion is performed. | Retention/deletion workers and processor propagation, identity-verification procedure, grievance contact/lifecycle evidence, live cookie/tracker scan, counsel-approved notices and legal/tax sign-off remain open. No compliance claim is made. |
| Finance | 🟡 In progress | Invoice/credit-note/returns/reconciliation schema and journal helper documented. | Accountant review, refunds/reconciliation workflows and finance UAT. |
| Release and security | 🔴 Storefront deployed; full commerce launch blocked | Security remediation PR #95 is merged; Fastify `5.12.8` and Zod `4.6.7` are locked. The production audit reported `No known vulnerabilities found` in [run 48500171290](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500171290), and integrated main CI [48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418) passed the audit and build. | Vercel API deployment quota is exhausted (100 deployments/day; retry after 24 hours), so the patched main commit has not yet been redeployed. Existing READY production deployment is still commit `619e9117`. Production API, Redis, OIDC/customer identity, media storage/CDN and shipping configuration are not complete; catalogue is empty; legal/tax approvals, backup restore drill, security/browser/load tests and UAT remain open. A READY storefront deployment is not a full ecommerce go-live approval. |

### Phase completion chart

Each `█` represents one phase milestone explicitly described as implemented and CI-validated in the roadmap; `░` represents a phase not yet recorded as fully complete.

`Phase completion percentage: not reported`

`Use workstream evidence and CI results; phase counts are not a code-completion metric.`

See the [phase-by-phase implementation record](docs/production-blueprint/13-implementation/README.md) for scope, and the [production-readiness report](docs/production-blueprint/13-implementation/12-production-readiness/README.md) for live blockers.

### Build and release status

| Gate | Status | Evidence / next action |
|---|---|---|
| Main-branch CI baseline | 🟢 Passed on latest verified application commit | [CI run 48507542950](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48507542950) passed on commit `971fda93e216d913cbb0bb0bf437b85589870a38`, including migrations/seeds, idempotency/concurrency, lint, typecheck, tests, production dependency audit and build. | Re-run after further security/admin integrations. |
| Refund approval workspace | 🟢 Merged and CI-validated | PR #115 (`8dd1ca9e`) adds controlled refund approval and explicit provider processing; backend now rejects processing while `PAYMENTS_ENABLED=false`, and ambiguous provider responses require reconciliation rather than retry. CI [48506909924](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48506909924) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Configure payment provider credentials and enablement only after business approval; no live refunds can be processed while disabled. |
| Manual shipment desk | 🟢 Merged and CI-validated | PR #114 (`e2f89bea`) adds manual shipment creation for packed/paid orders, controlled status transitions and duplicate-shipment prevention. No courier booking or tracking integration. CI [48506434344](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48506434344) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Complete warehouse evidence and staff UAT before live shipment use. |
| Customer-care operations | 🟢 Merged and CI-validated | PR #113 (`c7b515f0`) adds staff support-ticket acknowledgement, replies/internal notes/status, return approval/receipt/inspection, cancellation decisions and return item detail. CI [48505661612](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505661612) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Complete staff-role UAT and payment-provider refund reconciliation before live use. |
| Procurement and goods receipt workspace | 🟢 Merged and CI-validated | PR #112 (`9b4c1e8a`) adds supplier/variant lookups, multi-SKU PO creation, PO detail, partial goods receipt capture and QC handoff. CI [48505007622](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505007622) passed full migration, lint, typecheck, test, audit and build pipeline. | Seed approved supplier-product relationships and complete warehouse receipt/inspection UAT. |
| Privacy case management | 🟢 Merged and CI-validated | PR #111 (`3043bc60`) adds audited assignment, verification and controlled case status transitions with erasure completion guard. CI [48504203504](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48504203504) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Deletion execution and processor propagation remain blocked pending approved retention and legal policy. |
| Payment-disabled checkout safety | 🟢 Merged and CI-validated | PR #107 (`27c32de4`) adds the shared payment gate to preflight and order creation, with unit tests. PR CI [48503069001](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48503069001) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Keep `PAYMENTS_ENABLED=false` until a provider is configured and deliberately enabled; then rerun customer E2E. |
| Customer checkout and account journey | 🟢 Merged and CI-validated | PR #102 (`df58152f`) and retry-recovery PR #105 (`b8ab0673`) merged. Customer proxy/origin/return-path security tests merged in PR #109 (`c72194e1`). CI [48501773565](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48501773565), [48502465691](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48502465691) and [48503472812](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48503472812) passed PostgreSQL migrations/seeds, idempotency/concurrency, lint, typecheck, tests, dependency audit and build. Environment-isolation audit PR #103 (`4274f5de`) merged after CI [48502344641](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48502344641) passed. | Main-branch post-merge CI [48503694694](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48503694694) is queued; deploy after Vercel rate limit clears and complete live customer UAT. |
| Catalogue editor integration | 🟢 Merged and CI-validated | PRs #66 and #78 merged; integrated main CI [48497764151](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48497764151) passed with the extended category/attribute/media authoring code. | Production object storage/CDN, media previews/audit-history UI and staff UAT remain. |
| Full integrated lint/typecheck/tests/build | 🟢 Passed on current main | CI run [48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418) passed all required checks, including production dependency audit and build, on main application commit `6a67d0f8c7b86d8a6c62e1e2b79d3b18e3bcefa1`. | Re-run after remaining code merges; production API and live customer/staff journeys remain unverified. |
| Production storefront deployment | 🟡 Existing deployment READY; latest main redeploy rate-limited | [rah-by-rabenda.vercel.app](https://rah-by-rabenda.vercel.app) is READY on commit `619e9117`. Main now contains the patched dependency set and passed CI, but Vercel rejected a fresh deployment with HTTP 402 due to its 100-deployments/day API limit. Production `WEB_BASE_URL` and TLS connection settings were updated and will be picked up on the next successful deploy. | Retry after the Vercel quota resets or after the account resolves its deployment limit. Then complete backend, identity, catalogue, compliance and operational release gates before accepting live orders. |

### ETA and confidence

| Milestone | ETA | Confidence / dependency |
|---|---|---|
| Next verified green production build | **Completed 10 Dec 2026** | Current main CI and Vercel storefront deployment passed. |
| Full application implementation | **Not yet responsibly estimable** | Requires agent-by-agent scope/effort reports and integration findings; do not treat a 1–2 hour sprint target as a delivery commitment. |
| Full ecommerce launch | **Blocked; no reliable date** | Requires production API/Redis, customer and staff identity, storage/CDN, shipping fee and tax setup, populated approved catalogue, dependency/security audit, restore and incident drills, legal/tax approvals and UAT. |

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

The latest main-branch CI run [48507542950](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48507542950) completed successfully on `971fda93e216d913cbb0bb0bf437b85589870a38`, including PostgreSQL migrations/seeds, idempotency and concurrency checks, lint, typecheck, tests, production dependency audit and build. Several intermediate runs were cancelled by subsequent pushes; the latest completed run is authoritative.
