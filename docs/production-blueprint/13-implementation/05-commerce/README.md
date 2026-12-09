# Phase 6 — Commerce, cart, orders and payments

## Implemented
- Customer address book schema with postal/post-office references and address snapshots.
- Customer and guest cart models with unique active cart constraints and quantity bounds.
- Order records with separate order, payment and fulfilment states.
- Immutable order line and billing/shipping address snapshots.
- Append-only order event history.
- Payment transaction attempts, deduplicated provider webhook event ledger and refund request workflow.
- Request idempotency ledger for checkout/payment/refund operations.
- RLS enabled and browser table grants revoked.
- Authenticated customer cart read/add/update/remove endpoints with owner isolation, active-variant checks and per-variant quantity cap.
- Strict request schemas and tests for cart item validation.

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
- Razorpay order/signature/webhook/refund adapter and settlement reconciliation.
- Shipping serviceability/rate quote and COD policy.
- Promotions/coupon engine and GST accountant validation.
- End-to-end tests for duplicate webhooks, payment races, stock contention and partial refunds.
