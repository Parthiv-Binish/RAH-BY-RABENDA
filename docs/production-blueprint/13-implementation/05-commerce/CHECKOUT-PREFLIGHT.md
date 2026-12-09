# Checkout preflight

## Endpoint
`POST /api/v1/checkout/preflight`

Requires a verified customer identity and active saved address IDs. Customer identity is derived from the verified OIDC issuer and subject; a client cannot supply a customer ID.

## What it validates
- The shipping and billing addresses belong to the signed-in customer and are active.
- An active customer cart exists.
- Current effective-dated prices are read from the server, not accepted from the browser.
- Active catalogue variants and products are checked.
- Available stock is aggregated only from active warehouses.
- Active, date-effective GST tax-category metadata is used with the active finance policy to calculate standard line-level CGST/SGST or IGST using integer paise arithmetic.

## Deliberate launch gates
This endpoint is a preflight, not an order-placement endpoint. It always returns `canPlaceOrder: false` until both are implemented and configured:
- Finance-approved GST treatment, including tax-inclusive/exclusive price policy and place-of-supply rules.
- Courier serviceability and a live shipping-rate quote.

No grand total is returned, no stock is reserved, no order is created, and no payment is initiated by this endpoint. This prevents the system from inventing tax or shipping charges or accepting a stale browser-side price.

## Response
Returns INR subtotal in paise, server-read line prices, stock availability, address IDs, and machine-readable blockers. A future order-placement operation must revalidate all values in a single database transaction and use idempotency keys.
