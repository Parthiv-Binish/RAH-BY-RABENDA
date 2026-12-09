# Idempotent place-order API

## Endpoint
`POST /api/v1/checkout/place-order`

Requires a verified customer identity and `Idempotency-Key` header. Request body:
- `shippingAddressId`
- optional `billingAddressId` (defaults to shipping address)
- `shippingQuoteId`
- optional `customerNote`

## Transaction
The route:
1. Claims the idempotency key under a transaction-scoped advisory lock.
2. Locks the active customer cart and saved addresses.
3. Locks and validates the customer-owned, unexpired shipping quote.
4. Requires the quote's tax-policy version and both tax modes to still match the active Finance policy.
5. Revalidates active products/variants, current prices, GST categories, declared value and shipment weight.
6. Recalculates shipping GST and checks it against the stored quote tax breakdown.
7. Creates immutable order item and address snapshots.
8. Reserves stock in the quote's warehouse, writes stock ledger entries and initial order event.
9. Converts the cart, marks the shipping quote USED, stores the idempotent response and commits.

Any error rolls back the complete order, stock, quote and cart transaction.

## Response and next step
Returns the order ID/number and server-computed totals. Payment status remains PENDING; this route does not claim that the customer has paid. Razorpay payment initiation and customer payment confirmation are the next phase.

## Current blocker
The application currently has no concrete courier provider configured, so the shipping quote endpoint fails closed. Place-order requires a persisted, active shipping quote and cannot be used until a carrier adapter is configured and returns a valid quote.
