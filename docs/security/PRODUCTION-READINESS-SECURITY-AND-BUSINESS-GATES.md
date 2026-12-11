# Production security and business-readiness programme

**Status:** active engineering work; production is explicitly not approved.

This document is the release contract for the production-readiness workstream. A feature is not complete because a page, route, schema or provider adapter exists. Each item needs automated tests, browser verification where applicable, and documented evidence.

## Release policy

- Do not deploy a public production storefront or accept real customer orders until every P0/P1 gate below is closed.
- Keep `PAYMENTS_ENABLED=false`; payment routes must remain unmounted until Razorpay test-mode verification and business approval.
- VPS, DNS, production Neon credentials and provider credentials are external dependencies. Build and test their integration points now; do not fabricate credentials or claim live integration.
- Never seed a default administrator password or allow public staff registration. Staff access is provisioned out-of-band with least-privilege roles and mandatory MFA.
- The selected implementation uses OpenWA/WhatsApp-Web automation at the user's direction. It is unofficial, can disconnect or trigger account restrictions, and may require a license for first-contact messages. It is not equivalent to an official WhatsApp Business API or a production-grade identity provider. Production remains NO-GO until this risk is explicitly accepted, first-contact delivery is tested, session recovery is rehearsed and an operational fallback is approved.


## Current notification integration evidence (PR #146 merged)

- Gmail SMTP bridge uses STARTTLS on port 587 and expects a dedicated Gmail mailbox with a Google App Password. Store credentials only in the VPS environment file. The identity provider's own hosted signup/recovery email transport must be configured separately; the bridge handles storefront transactional email.
- `rmyndharis/OpenWA` runs in its own Compose service using the pinned GHCR release image `ghcr.io/rmyndharis/openwa:0.36.0`. Verify its registry digest and release provenance before deployment. Its port is bound to VPS loopback only, the linked-device session is persisted in `openwa_sessions`, and its API master key is separate from the internal notification-service token. Pin `OPENWA_IMAGE` to a tested immutable digest before production.
- Authenticated customers can request a WhatsApp OTP for a saved delivery-address phone. The code is six digits, HMAC-protected at rest, bound to customer/address, expires in five minutes, is single-use, and has a five-attempt ceiling plus one-request-per-minute/five-per-day rate limits. Changing the saved phone invalidates verification and pending challenges.
- This is saved-contact verification only; it does not implement WhatsApp login MFA or replace OIDC login. If OpenWA cannot accept the OTP, the challenge is invalidated; email is not used as a substitute for phone ownership proof.
- Order email is queued only for a valid OIDC `email` claim with `email_verified: true`. WhatsApp order updates are queued only for a phone with `phone_verified_at`. Both use a transactional PostgreSQL outbox with bounded retries and stable idempotency keys.
- Provider delivery receipts/read receipts are not asserted. OpenWA API acceptance is not proof of delivery. Gmail SMTP and OpenWA still require real credentials, session pairing and browser/UAT on the VPS.

## P0 — must pass before any production release

### Identity, login and account lifecycle
- [ ] Customer signup with verified email and/or verified mobile; explicit consent and terms acceptance.
- [ ] Customer sign-in, sign-out, account linking and duplicate-identity handling.
- [ ] Google sign-in through a configured OIDC provider; verify issuer, audience, nonce, state, PKCE, callback allowlist and verified-email semantics.
- [ ] Password reset/recovery, expired/replayed token rejection and session revocation (if password auth is enabled).
- [ ] OTP issue/verify/resend with purpose binding, cryptographic randomness, hashed-at-rest codes, one-use consumption, short expiry, attempt ceiling and resend cooldown.
- [ ] OTP provider abstraction with delivery receipts, bounded retries, idempotency, timeout handling and dead-letter/manual recovery.
- [ ] Staff OIDC, enforced MFA, staff provisioning/deprovisioning, role expiry and least privilege; no self-service staff signup.
- [ ] Session rotation, secure cookie attributes, refresh-token rotation/reuse handling, expiry and logout semantics.
- [ ] Cross-account linking, account takeover, email/mobile change and recovery abuse tests.

### Abuse and request protection
- [x] API-level Redis-backed request limits with stricter authentication and OTP buckets; production fails closed if shared limiter storage is unavailable.
- [x] Apply shared Redis-backed IP limits to staff/customer OIDC login initiation and OIDC callback routes; production fails closed if trusted client IP or Redis is unavailable. Account/destination quotas and Next.js general proxy-route limits remain open.
- [ ] Separate limits by IP, account/subject, destination phone/email and operation; avoid attacker-controlled forwarded headers.
- [ ] Bot friction / CAPTCHA escalation for suspicious signup, login and OTP traffic.
- [ ] Lockout/backoff policy that resists brute force without enabling trivial denial-of-service against victims.
- [ ] Alerting for credential stuffing, OTP spend spikes, enumeration, repeated failures and provider delivery anomalies.
- [ ] Confirm trusted-proxy chain and client IP handling for the final Caddy/VPS topology.

### Application and API security
- [ ] CSRF and origin checks on every cookie-authenticated state-changing route.
- [ ] CORS allowlist, CSP, HSTS, clickjacking protection, MIME sniffing protection and safe referrer policy.
- [ ] Authorization tests for every customer-owned resource (IDOR/cross-customer access) and every staff permission/scope.
- [ ] Input schemas, output encoding, SQL parameterization and safe error responses across all routes.
- [ ] Upload MIME/signature/size checks, malware scanning strategy, signed URL expiry and private-object access tests.
- [ ] Secret scanning, dependency audit, SBOM, container scan and vulnerability triage with no unresolved critical/high findings.
- [ ] Audit trail for login, role grants, customer PII access, price changes, stock, refunds, exports and provider configuration.
- [ ] Rate-limit, webhook replay, idempotency, concurrency and denial-of-service tests.

### Business logic and transaction integrity
- [ ] Server-authoritative prices, tax, discounts, shipping and totals; never trust browser-submitted totals.
- [ ] Cart revalidation for price, availability, variant status, quantity and promotions before order creation.
- [ ] Atomic stock reservation, reservation expiry, oversell contention tests and safe compensation on failure.
- [ ] Order/payment state machine: valid transitions only; idempotent retry; no paid order without verified provider capture.
- [ ] Razorpay test-mode create/order/signature/webhook/capture/failure/refund/duplicate/timeout/reconciliation tests.
- [ ] Cancellation, return, refund and partial fulfilment policy tests, including maker-checker approvals and audit history.
- [ ] Shipping serviceability, PIN/post-office mapping, fee/tax calculation, warehouse allocation and manual shipment workflow tests.
- [ ] GST rounding, invoice/credit-note numbering, tax-inclusive/exclusive calculations and accountant sign-off.
- [ ] Inventory ledger immutability, PO/GRN/QC, transfers, cycle counts and negative-stock prevention.
- [ ] Support/privacy request authorization, identity verification, retention/deletion and processor propagation.

### Storefront UI/UX and accessibility
- [ ] Full browser journey: browse, search, filters, product detail, variant selection, wishlist, cart, address, checkout, order history, returns and support.
- [ ] Signup/login/recovery/Google/OTP journeys with validation, loading, empty, error, retry and expired-session states.
- [ ] Responsive checks on common mobile/tablet/desktop sizes; keyboard-only and screen-reader checks.
- [ ] WCAG 2.2 AA review for keyboard navigation, focus, labels, contrast, errors, dialogs and status announcements.
- [ ] Prevent double submission and stale cart/checkout state; preserve recoverable user input.
- [ ] Performance budgets for Core Web Vitals, image sizing, caching, bundle size and route loading.
- [ ] SEO metadata, canonical URLs, structured product data and noindex for private account/admin routes.

## P1 — operational readiness
- [ ] VPS Compose deployment rehearsal, firewall/SSH hardening, TLS renewal, health/readiness and rollback.
- [ ] Neon backup/PITR configuration and a successful restore drill; migration rollback/forward strategy.
- [ ] Redis persistence/ACL/network isolation and failover behavior.
- [ ] Structured logs with PII/token redaction, metrics, traces, alert routing and incident runbooks.
- [ ] Scheduled worker monitoring, retry ceilings, dead-letter handling and idempotent replay.
- [ ] Privacy notice, terms, shipping/returns/refund policy, grievance contact and Indian legal/tax review.
- [ ] Staff onboarding/offboarding, emergency access, MFA recovery and periodic access review.
- [ ] Load, soak, backup-restore, disaster-recovery and incident-response exercises.

## Current code evidence

- Staff and customer login entry pages and generic OIDC Authorization Code + PKCE flow exist.
- API validates OIDC access-token issuer, audience, signature and expiry; staff routes require an MFA claim and RBAC grant.
- The OIDC implementation is provider-generic. Google sign-in is not considered verified until the Google/OIDC provider configuration and browser UAT are completed.
- Customer registration and recovery entry pages now exist and delegate to explicitly configured provider-hosted URLs. `AUTH_OIDC_SIGNUP_URL` and `AUTH_OIDC_RECOVERY_URL` are accepted only when HTTPS and on the exact configured `AUTH_OIDC_ISSUER` origin; unset or invalid URLs fail closed. Provider-side signup/recovery configuration and end-to-end browser verification remain required.
- The notification bridge now integrates the selected `rmyndharis/OpenWA` multi-session API, provisions a named session and sends through the documented session-scoped text endpoint. Live API-key bootstrap, QR pairing, first-contact licensing, provider reliability and operational risk acceptance remain unverified until VPS UAT.
- The API rate-limit hook is now implemented on this branch. It uses shared Redis counters in production, stricter auth/OTP path policies, returns 429 with Retry-After, and fails closed with 503 if Redis is unavailable. Local/test mode uses a bounded in-memory fallback only.
- Rate limiting on the Next.js storefront/auth endpoints, destination/account-based quotas, bot controls and provider-specific OTP protections remain open.
- Google login remains an upstream identity-provider configuration: enable Google on the selected OIDC provider, use production-owned OAuth credentials, and verify the resulting issuer/audience/claims in browser UAT.
- The storefront now exposes `/register` and `/forgot-password` provider-hosted lifecycle entry points; `/login` links to both. Customer callback failure routing covers exact `/account`, `/checkout`, `/orders` and `/support` destinations.
- No external provider or production credential is configured by this code change.

## Verification evidence required

For each checked item, record:
1. source path and implementation commit;
2. automated test name and CI run;
3. browser/device/provider test evidence where relevant;
4. failure-mode test and recovery behavior;
5. owner/approval for business, legal, finance or security decisions.

The release register must remain blocked while any P0 item is unchecked. A green build alone is not production approval.
