# Phase 6 — Commerce, cart, orders and payments

## Implemented
- Customer address book schema with postal/post-office references and address snapshots.
- Customer and guest cart models with unique active cart constraints and quantity bounds.
- Order records with separate order, payment and fulfilment states.
- Immutable order line and billing/shipping address snapshots.
- Append-only order event history.
- Payment transaction attempts, deduplicated provider webhook event ledger, customer Razorpay order initiation/callback verification, payment retry policy, staff refund approval/processing and refund webhook workflow; provider endpoints are disabled until explicit activation.
- Request idempotency ledger for checkout/payment/refund operations.
- RLS enabled and browser table grants revoked.
- Authenticated customer cart read/add/update/remove endpoints with owner isolation, active-variant checks and per-variant quantity cap.
- Strict request schemas and tests for cart item validation.

## Provider activation policy
- `PAYMENTS_ENABLED=false` by default; Razorpay routes are not mounted unless explicitly enabled and all three credentials are present.
- Razorpay activation is deferred until the business is ready to connect the provider. Never accept a browser payment-success redirect as proof of payment.
- No courier API is called. The business sets `MANUAL_SHIPPING_FEE_MINOR` in paise and an optional `MANUAL_SHIPPING_SERVICE_CODE` in the server secret store. An unset fee blocks shipping quotes; zero is only allowed when explicitly configured as free shipping.
- Manual shipping quotes are server-created, expire after 30 minutes, are bound to the current cart snapshot and carry the configured GST treatment. This is not carrier serviceability confirmation or shipment booking.

## Rules
- Browser totals are never trusted; quote, tax, shipping, coupon and stock are recalculated on the server.
- Payment state is only advanced by verified provider events or reconciled provider API results, never by a browser redirect alone.
- Every webhook is signature-verified, deduplicated and processed idempotently.
- Orders preserve immutable product, variant, price, tax and address snapshots.
- Order, payment and fulfilment states are independent state machines.
- Refund request and approval must be separated for high-value refunds.

## Pending
- Customer account provisioning and address CRUD APIs.
- Checkout quote/create flows with inventory reservations.
- Razorpay activation, customer Checkout SDK/UI, provider test-account end-to-end verification, webhook registration, settlement/fee reconciliation and finance sign-off (intentionally deferred).
- Courier integration (intentionally deferred); current checkout supports an explicitly configured manual flat shipping fee and fails closed when it is unset.
- Promotions/coupon engine and GST accountant validation.
- Full browser/API end-to-end tests for duplicate provider webhooks, payment races, stock contention, ambiguous provider responses and partial refunds.
