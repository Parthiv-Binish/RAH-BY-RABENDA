# RAH BY RABENDA

Project documentation and implementation for the RAH BY RABENDA digital commerce platform.

## Latest integration snapshot — 10 December 2026

This section supersedes older status notes further below where they conflict. It records repository and CI evidence; it is not a production launch approval.

| Area | Current code status | Remaining verification / dependency |
|---|---|---|
| Main application | Security hardening, VPS Docker/Compose packaging, customer storefront redesign, official India postal importer, customer registration/recovery entry pages and OIDC callback routing fix are merged. | Complete live browser/UAT and production environment rehearsal. |
| Storefront auth protection | Shared Redis-backed IP limits cover staff/customer OIDC login initiation and OIDC callback. Registration and recovery pages delegate only to explicitly configured HTTPS identity-provider URLs on the OIDC issuer origin. Customer callback failure routing is covered by tests. | Provider-side signup/recovery setup and browser UAT, Google upstream provider setup, per-account/destination quotas, CAPTCHA escalation and alerting remain open. |
| India postal master | Department of Posts OGD importer is merged and CI-validated. It is paginated and idempotently upserts districts, PIN codes and post offices. | No dataset was imported: a protected `DATAGOVINDIA_API_KEY` and the current official `OGD_PINCODE_RESOURCE_ID` are required. Review staging import results before production use. |
| VPS packaging | Multi-stage API/storefront images, private Compose networking, Redis persistence, Caddy HTTPS and deployment runbook are merged. | No VPS was provisioned or contacted. DNS, firewall, SSH, production secrets, restore rehearsal and deployment remain external operations. |
| Notifications | Gmail SMTP bridge and isolated `rmyndharis/OpenWA` multi-session API service are merged. Order email requires a verified OIDC email claim; WhatsApp order updates require a verified saved-address phone. Customer phone OTP, HMAC-at-rest, resend/attempt limits, transactional outbox and retry worker are implemented. | Add Gmail App Password, configure the identity provider's SMTP separately, pair the OpenWA session, pin the OpenWA image, test first-contact licensing and complete browser/UAT. OpenWA is unofficial and carries account restriction risk. |
| Razorpay | Checkout initiation and signed callback integration are in code. | `PAYMENTS_ENABLED=false`; run provider test-mode, webhook, refund and reconciliation tests before any activation. |
| CI | PR #146 passed migrations/seeds, idempotency/concurrency, Python notification tests, lint, typecheck, API tests, dependency audit and app build. The matching container workflow built API, storefront and notification images, smoke-tested the notification bridge and validated Compose. | Post-merge main CI is running; browser/UAT and real SMTP/OpenWA provider tests remain open. |
| Vercel | Existing storefront deployment remains available. | Latest redesign deployment was rate-limited by the Vercel deployment quota; merged main code has not been proven live on the public deployment. |
| Production readiness | <strong>NO-GO</strong> | Production OIDC/MFA, OpenWA session pairing and first-contact license validation, tax/shipping approvals, catalogue/stock data, monitoring, backup/restore, browser accessibility/security/load testing and legal/finance sign-off remain open. |

### Verified integration commits

- PR [#139](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/139): security and VPS deployment foundation — merged.
- PR [#137](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/137): retail homepage, customer login and account hub — merged.
- PR [#140](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/140): official India postal master importer — merged.
- PR [#141](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/141): storefront OIDC rate limits — merged; validation and container build passed before merge.
- PR [#143](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/143): latest green CI readiness snapshot — merged.
- PR [#144](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/144): customer registration/recovery entry points and callback routing fix — merged.
- PR [#146](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/146): Gmail SMTP, OpenWA, customer phone verification OTP, transactional outbox and VPS setup — merged.

The implementation roadmap now records phases 0–35 (36 phases). Eleven phase milestones are explicitly CI-validated: 12, 13, 18–23, 28, 34 and 35. This phase count is not a percentage of total engineering effort.

---

## Project progress dashboard

> **Snapshot date:** 10 December 2026, 18:11 IST. This dashboard is a manually maintained snapshot of the implementation roadmap, not a live CI integration. Update it whenever a workstream changes status. Percentages below count explicitly completed phase milestones, not lines of code or total effort.
>
> **Documentation refresh note:** The VPS packaging and customer Razorpay Checkout.js integration are on the active `build/vps-deployment-readiness` branch in PR #138. The latest combined VPS packaging and Razorpay Checkout.js changes passed application CI run [48541981059](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48541981059) and container build run [48541981041](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48541981041) on commit `da255be0e723550df6bcd7516c30d738f87025c7`. PR #138 now targets `main`. This dashboard does not claim production deployment or provider test-account verification.

### Overall snapshot

| Measure | Current status | Meaning |
|---|---:|---|
| Documented implementation phases | 34 / 34 | Phases 0–33 have status notes in the implementation roadmap. |
| Explicitly completed and CI-validated phase milestones | 9 / 34 (26%) | Phases 12, 13, 18–23 and 28 are described as implemented/verified in the roadmap. This is a phase-count metric, not a claim that 27% of all product work is finished. |
| Partially implemented / awaiting verification | 25 / 34 | Remaining phases have open implementation, integration, evidence or validation work. |
| Production release gates | 0 confirmed closed | The release checklist still records external and operational blockers; no production-readiness claim is made. |

### Workstream progress

| Workstream | Status | Completed evidence | Remaining work |
|---|---|---|---|
| Foundation and CI | 🟢 Main CI verified | Main application commit `6a67d0f8c7b86d8a6c62e1e2b79d3b18e3bcefa1` passed frozen install, PostgreSQL migrations/seeds (including idempotent/concurrent reruns), lint, typecheck, tests, production dependency audit and build in [CI run 48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418). | Re-run after remaining integrations; add browser E2E, accessibility and deployed-environment verification. |
| Identity and access | 🟡 In progress | OIDC verifier, scoped authorization, RBAC schema and tests documented. | Configure real production IdP, staff MFA and run live authorization/session tests. |
| Neon database | 🟢 Production and isolated staging branches provisioned | Neon project `rah-by-rabenda` in AWS Singapore, PostgreSQL 18.7. Production and separate staging branch `br-divine-sea-bi8iuwws` each have the 28-migration/15-seed baseline. Vercel Preview/Development DB variables point to staging; production variables remain on production. `rah_app_runtime` has public-schema DML only, no owner membership and no `app_private` usage. Neon Auth sign-up and localhost access are disabled pending approved OIDC. | Production data is empty for states, districts, postal codes, post offices, catalogue, tax categories and warehouses. Verify API connectivity, backup/PITR, restore drill and connection-pool limits; populate approved reference/business data. |
| Catalogue and admin | 🟢 Core and extended authoring merged | Product/variant editor, maker-checker pricing, category create/edit/archive, hierarchy validation, attribute definitions/assignment, CSV preview/import history, signed media upload and audited media metadata operations are merged (PRs #66 and #78). | Add media previews/audit-history UI, configure production object storage/CDN, provision staff roles/MFA and complete catalogue UAT. |
| Customer storefront | 🟡 Storefront deployed; customer journey code merged | Existing responsive storefront remains deployed at [rah-by-rabenda.vercel.app](https://rah-by-rabenda.vercel.app). PR [#102](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/102) adds customer sign-in entry, server cart sync, Indian address book, checkout, order history, cancellation/return requests and support centre. PR [#105](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/105) adds persisted idempotent order-request recovery after reload. Both PR CI runs [48501777427](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48501777427) and [48502465691](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48502465691) passed all checks including build. | Configure customer OIDC and API_BASE_URL, provision customer identities, import approved PIN/post-office data, activate tax policy/manual shipping, populate catalogue and run authenticated browser E2E/UAT. New code is merged but not deployed; Vercel rate limit remains. |
| Commerce and payments | 🟡 Checkout code merged; payment gate safely blocks live orders | Cart/address/order lifecycle, idempotent cart sync, saved-address management, server shipping quote/preflight, order history, cancellation/return requests, invoice API, support tickets and retry-safe order submission recovery are implemented. PR #110 ensures customer cart prices include only approved price records. PR #107 adds a server-side `PAYMENTS_ENABLED` gate: preflight reports `PAYMENT_PROVIDER_DISABLED` and order creation returns 503 before reservation/order writes while no provider is configured. Razorpay remains disabled and no COD/manual payment is invented. | Deploy/configure API service, customer OIDC and API_BASE_URL; import postal data, provision customers/catalogue stock, activate effective GST policy, approved manual shipping and a payment provider before accepting orders; complete authenticated checkout E2E. |
| Operations and inventory | 🟡 Workflow code present; production API/UAT pending | Stock ledger/reservations, adjustments, transfers, cycle counts, multi-SKU purchase orders, independent PO approval, partial goods receipts and QC handoff are implemented. PR #112 adds procurement/receipt forms; PR #113 adds staff support acknowledgement/replies/status, return decisions/receipt/inspection and cancellation decisions; PR #114 adds manual shipment creation and verified status events without courier integration; PR #115 adds refund approval and explicit provider processing with the `PAYMENTS_ENABLED` guard. CI [48505007622](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505007622) and [48505661612](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505661612) passed full migration, lint, typecheck, tests, audit and build. | Deploy API/workers, configure Redis-compatible queue/cache and staff identity/MFA, import approved supplier/catalogue data, provision warehouse roles and complete concurrency/load/UAT. Refunds remain provider-dependent. No courier integration. |
| Privacy and compliance | 🟡 Case workflow implemented; legal release gates remain | Cookie preferences, customer privacy-request intake/tracking, staff case queue, access auditing and India release approval register are implemented. PR #111 adds staff assignment, requester verification, audited status transitions and a permission-scoped staff directory. Erasure closure is blocked until a completed non-dry-run deletion job exists; no automatic deletion is performed. | Retention/deletion workers and processor propagation, identity-verification procedure, grievance contact/lifecycle evidence, live cookie/tracker scan, counsel-approved notices and legal/tax sign-off remain open. No compliance claim is made. |
| Finance | 🟡 In progress | Invoice/credit-note/returns/reconciliation schema and journal helper documented. | Accountant review, refunds/reconciliation workflows and finance UAT. |
| Release and security | 🔴 Storefront deployed; full commerce launch blocked | Security remediation PR #95 is merged; Fastify `5.12.8` and Zod `4.6.7` are locked. The production audit reported `No known vulnerabilities found` in [run 48500171290](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500171290), and integrated main CI [48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418) passed the audit and build. | Vercel API deployment quota is exhausted (100 deployments/day; retry after 24 hours), so the patched main commit has not yet been redeployed. Existing READY production deployment is still commit `619e9117`. Production API, Redis, OIDC/customer identity, media storage/CDN and shipping configuration are not complete; catalogue is empty; legal/tax approvals, backup restore drill, security/browser/load tests and UAT remain open. A READY storefront deployment is not a full ecommerce go-live approval. |

### Phase completion chart

Each `█` represents one phase milestone explicitly described as implemented and CI-validated in the roadmap; `░` represents a phase not yet recorded as fully complete.

`Completed: 9 / 34 (26%)`

`█████████░░░░░░░░░░░░░░░░░░░░░░░░░`

Completed phase milestones: **12, 13, 18, 19, 20, 21, 22, 23, 28**. See the [phase-by-phase implementation record](docs/production-blueprint/13-implementation/README.md) for the scope and caveats of every phase.

### Build and release status

| Gate | Status | Evidence / next action |
|---|---|---|
| Main-branch CI baseline | 🟢 Passed on latest verified application commit | [CI run 48500971418](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48500971418) passed on application commit `6a67d0f8c7b86d8a6c62e1e2b79d3b18e3bcefa1`, including migrations/seeds, idempotency/concurrency, lint, typecheck, tests, production dependency audit and build. | Re-run after further security/admin integrations. |
| Refund approval workspace | 🟢 Merged and CI-validated | PR #115 (`8dd1ca9e`) adds controlled refund approval and explicit provider processing; backend now rejects processing while `PAYMENTS_ENABLED=false`, and ambiguous provider responses require reconciliation rather than retry. CI [48506909924](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48506909924) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Configure payment provider credentials and enablement only after business approval; no live refunds can be processed while disabled. |
| Manual shipment desk | 🟢 Merged and CI-validated | PR #114 (`e2f89bea`) adds manual shipment creation for packed/paid orders, controlled status transitions and duplicate-shipment prevention. No courier booking or tracking integration. CI [48506434344](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48506434344) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Complete warehouse evidence and staff UAT before live shipment use. |
| Customer-care operations | 🟢 Merged and CI-validated | PR #113 (`c7b515f0`) adds staff support-ticket acknowledgement, replies/internal notes/status, return approval/receipt/inspection, cancellation decisions and return item detail. CI [48505661612](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505661612) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Complete staff-role UAT and payment-provider refund reconciliation before live use. |
| Procurement and goods receipt workspace | 🟢 Merged and CI-validated | PR #112 (`9b4c1e8a`) adds supplier/variant lookups, multi-SKU PO creation, PO detail, partial goods receipt capture and QC handoff. CI [48505007622](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48505007622) passed full migration, lint, typecheck, test, audit and build pipeline. | Seed approved supplier-product relationships and complete warehouse receipt/inspection UAT. |
| Privacy case management | 🟢 Merged and CI-validated | PR #111 (`3043bc60`) adds audited assignment, verification and controlled case status transitions with erasure completion guard. CI [48504203504](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48504203504) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Deletion execution and processor propagation remain blocked pending approved retention and legal policy. |
| Payment-disabled checkout safety | 🟢 Merged and CI-validated | PR #107 (`27c32de4`) adds the shared payment gate to preflight and order creation, with unit tests. PR CI [48503069001](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48503069001) passed migrations/seeds, lint, typecheck, tests, dependency audit and build. | Keep `PAYMENTS_ENABLED=false`; PR #138 adds customer Razorpay Checkout.js flow and restricts the customer proxy to payment-order/verify routes. Provider test-mode E2E and webhook registration remain. |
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
- GST, HSN/SAC, invoice and manual shipping policies require appropriate business/finance validation. Courier integration is intentionally excluded. Razorpay Checkout.js and server payment flows are wired in the deployment branch, but provider test-mode verification and finance approval remain outstanding; `PAYMENTS_ENABLED=false` remains mandatory until those gates pass.

> The policy pages in the current application are marked as drafts and contain placeholders. The implementation is not a claim of legal or regulatory compliance and must be reviewed against the actual production data flows and current Indian law before launch.

## Deployment configuration

- Render staging resources are defined in `render.yaml`; syncing can create billable services and must be reviewed before syncing.
- Vercel storefront configuration is in `apps/storefront/vercel.json`; set project Root Directory to `apps/storefront`.
- Configure the pooled `DATABASE_URL` for API runtime. Keep `DATABASE_URL_UNPOOLED` in the migration job only; the VPS Compose file deliberately does not pass the direct migration credential to the long-running API. Set `DATABASE_SSL=true`.
- Configure production OIDC, Redis/queue and provider secrets through protected environment settings, never Git.
- A Vercel production project/deployment exists, but no VPS has been provisioned and no VPS domain/DNS has been configured.

## CI status

The current VPS-readiness branch (`build/vps-deployment-readiness`) passed GitHub Actions CI run [48540265861](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48540265861): PostgreSQL migrations/seeds and idempotency/concurrency checks, lint, typecheck, tests, production dependency audit and application build. Container workflow [48540266004](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/actions/runs/48540266004) also passed production-only image builds, compiled migration/seed execution against disposable PostgreSQL, API and storefront runtime smoke tests, and Compose configuration validation. The canonical `pnpm-lock.yaml` is committed and frozen installs are enforced. These checks validate build artifacts, not a live VPS, production OIDC, live Neon restore, or customer UAT.


## VPS deployment preparation

A Docker-based VPS deployment package is proposed for `main` in [PR #138](https://github.com/Parthiv-Binish/RAH-BY-RABENDA/pull/138) (base `main`, head `build/vps-deployment-readiness`): multi-target API/storefront images, private Compose networking, persistent Redis, one-shot Neon migration/seed job, Caddy HTTPS ingress, scheduled worker examples, and a secret-free environment template. See [VPS Docker deployment runbook](docs/deployment/VPS-DOCKER-DEPLOYMENT.md).

The package has passed the latest application CI and container build workflows, including image builds, compiled migration/seed smoke tests, API/storefront runtime smoke tests, and Compose validation. It has **not** been deployed to a real VPS. The code package is deployable once environment-specific prerequisites are configured. Actual hosting remains blocked on a business-selected VPS, DNS/domain, production Neon credentials and restore rehearsal, identity-provider tenant/client and staff/customer role provisioning, approved shipping/GST policy, product catalogue/stock/media, and operational/legal/UAT sign-off. Keep `PAYMENTS_ENABLED=false`; Razorpay activation is a separate later workstream.

## CRM customer 360 workspace (feature branch)

The staff CRM workspace is available at `/admin/crm` on `feat/admin-home-dashboard`. It provides a permission-gated customer reference directory and a customer 360 view containing order history, support-ticket history, active tags and latest purpose/channel consent decisions. Staff-only notes are written transactionally and audited. The CRM view intentionally omits direct contact details and full address lines. The new `0035_crm_customer_permissions.sql` migration adds separate read and note permissions; the API also requires staff identity, MFA and an active role grant. The branch has been reconciled with current `main`; final CI, container, migration and seed validation must pass on the latest head before merge.


## Additional staff workspaces (feature branch)

The current implementation branch also includes:

- `/admin/staff`: platform-admin-only provisioning of existing OIDC subjects, staff provisioning, suspension/reactivation, scoped role grants/revocation, custom role creation, granular permission editing, expiry validation and last-platform-admin protection. New staff receive no role until a separate least-privilege grant is made.
- `/admin/content`: versioned homepage content editor for announcement strip, hero copy and internal calls to action. Draft creation and publication are separated by permissions; the author cannot publish their own draft. The public homepage reads only the published revision and falls back to built-in content if the CMS is unavailable.
- `/admin/reports`: aggregated sales, inventory and customer reports. Sales default to a 30-day window and subtract successful refunds from net captured order value. Inventory low-stock rows currently use a visible five-unit threshold; inventory valuation and audited profit reporting are not included.

New database migrations `0036_staff_administration_permissions.sql`, `0037_storefront_content_cms.sql` and `0038_reporting_permissions.sql` introduce restricted permissions and versioned content tables. These changes are committed to `feat/admin-home-dashboard`. Seed `0023_admin_workspace_permissions.sql` applies the new role grants after all system roles are created; migrations run before seeds, so these grants must remain in the seed sequence.


- `/admin/suppliers`: supplier directory with supplier creation, legal/contact/GSTIN updates, active/inactive/on-hold status, purchase-order history counts and audited changes. Supplier records are retained; deletion is intentionally not exposed.
- Migration `0039_supplier_management_permissions.sql` grants supplier master management to platform administrators and procurement managers.


The WhatsApp bridge uses the selected `rmyndharis/OpenWA` session API (not the legacy Easy API). See [notification bridge setup](apps/notifications/README.md) for API key bootstrap, session pairing and operational caveats.
