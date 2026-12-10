# Razorpay security boundary

## Implemented and provider-ready
- Constant-time HMAC-SHA256 verifier for webhook signatures using exact raw body bytes.
- Constant-time HMAC-SHA256 verifier for checkout order/payment callback signatures.
- Server-only Razorpay Orders and Refund API clients with integer INR paise, bounded timeouts, response validation and bounded provider errors.
- Customer payment initiation is wired to the server order client. It verifies customer ownership, payable order state, amount and active stock reservations; it is idempotent and reuses pending provider orders.
- Checkout callback verification matches the signed-in customer's internal order and provider order. A browser callback can mark AUTHORIZED only, never CAPTURED.
- Webhook processing preserves raw bytes, verifies HMAC before parsing, deduplicates provider event IDs and applies payment/order/inventory changes transactionally.
- Captured-payment events validate provider order, INR currency and amount before consuming stock; incomplete/expired reservations put the order on hold for manual review.
- Failed-payment events and refund processing have guarded state transitions; refund processing remains disabled with the payment feature flag.
- Configuration keeps `PAYMENTS_ENABLED=false` by default and requires the key ID, key secret and webhook secret together before activation.

## Still required before enabling payments
- Complete provider account onboarding and obtain separate test/live credentials.
- Register the exact production webhook URL and secret with the provider; subscribe to the required payment and refund event types.
- Run end-to-end provider test-mode checkout, duplicate callback/webhook, timeout/ambiguous response, retry ceiling, capture/stock contention, partial refund and refund webhook scenarios.
- Reconcile payment and refund state against provider APIs and settlement reports; confirm accounting treatment, fees, GST and chargeback handling with finance.
- Keep test and live credentials separate and configure them only through the protected API environment. Never commit them or pass them to the storefront/Caddy containers.
- Complete provider account, fee, tax, privacy, legal and finance sign-off before production activation.

No live credentials, provider test transactions or production activation have been performed.
