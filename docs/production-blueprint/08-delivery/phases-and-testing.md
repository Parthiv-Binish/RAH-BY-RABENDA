# Delivery Phases, Backlog and Testing

## Phase 0 — Discovery
Confirm store/warehouse count, fulfilment, COD, returns, courier, tax, providers, volumes, budget, team and brand direction. Approve UX, architecture, threat model, risk register and environments.

## Phase 1 — Foundation
Repo, CI, environments, frontend shell, API, migrations, auth, MFA/RBAC, RLS, audit, config, master-data framework and monitoring. Exit: secure staff access, master CRUD/import and audit verified.

## Phase 2 — Catalogue/storefront
Products, categories, attributes, variants, SKU, media, SEO, CMS/banner, home, PLP/search/PDP, wishlist/cart, profile, multi-address and PIN lookup. Exit: content changes without code deploy; mobile UX accepted.

## Phase 3 — Checkout/commerce
Pricing/promotions, tax/shipping, reservation, Razorpay test mode, webhook, orders, invoices and transactional notifications. Exit: success/failure/duplicate webhook/stock race/cancel tests pass.

## Phase 4 — Inventory/POS/operations
Stock ledger, receipts, adjustments, transfers, counts, POS sessions, billing, receipts, returns, cash reconciliation and supplier POs. Exit: online/POS stock reconciles and permissions pass.

## Phase 5 — CRM/campaigns
Customer 360, segments, consent, support inbox, campaigns, coupons, scheduled banners, WhatsApp adapter and provider decision. Exit: approval/suppression/schedule/pause/report tested.

## Phase 6 — Finance/returns/analytics
Returns/exchanges, refunds, settlement reconciliation, GST/accountant validation and dashboards. Exit: finance and operations UAT sign-off.

## Phase 7 — Native apps
Reuse APIs/design system; customer app, push, deep links, device/security tests and store submission.

## Phase 8 — Production migration/launch
VPS hardening, DB/Redis rehearsal, backup/restore, load/security tests, cutover/rollback and go-live approval.

## Sprint order proposal
1 repo/CI/ADRs; 2 identity/roles/audit/master data; 3 catalogue/admin; 4 storefront/CMS; 5 search/PDP/cart; 6 address/PIN/checkout; 7 Razorpay/order; 8 inventory/fulfilment; later POS, procurement, CRM, campaigns, finance, apps. Do not promise dates before estimation.

## Test strategy
Unit pricing/tax/promotion/state/permissions; integration Postgres/Redis/providers; contract OpenAPI/webhooks; E2E registration/OTP/search/cart/checkout/payment/tracking/return/POS; security RLS/IDOR/CSRF/XSS/injection/upload/rate-limit/replay; performance load/stress/soak; accessibility; resilience DB/Redis/provider/worker outage and restore; operational UAT.

## Critical scenarios
Concurrent purchase of last unit; duplicate/out-of-order Razorpay webhook; browser callback alone not paid; payment succeeds while order processing fails; coupon cap race; campaign timezone boundary; stale banner rollback; address changed after order; valid PIN but courier unavailable; multiple post offices; partial return/refund; POS cash variance; refund approval; WhatsApp outage; Redis outage; cross-store access denial; successful backup restore.

## Go-live acceptance
P0 owner sign-off; no critical/high security defect; payment and settlement reconciliation; GST/invoice accountant review; courier/returns tested; consent/templates validated; catalogue quality; restore evidence; monitoring/alerts; RPO/RTO tested; load target met; rollback and incident contacts tested; policies published; staff trained.
