# Razorpay customer payment initiation

## Initiation endpoint
`POST /api/v1/payments/razorpay/orders/:orderId`

- Requires customer authentication and an `Idempotency-Key`.
- Verifies the order belongs to the customer and remains in PLACED/PENDING or the supported failed-payment retry state.
- Requires every order stock reservation to remain active and extends its expiry while payment is initiated.
- Creates or reuses the order's payment transaction under a row lock.
- Creates the Razorpay provider order server-side using the secret key and the persisted order total in paise.
- Returns only the public key ID, Razorpay order ID, amount in paise, currency and internal identifiers.
- Never returns or logs the key secret.
- Repeated requests reuse a pending provider order. Failed/cancelled attempts follow a tested policy with a maximum of three attempts.

## Checkout callback verification
`POST /api/v1/payments/razorpay/verify`

- Verifies the Razorpay checkout HMAC signature server-side.
- Matches provider order ID to the signed-in customer's internal order and payment transaction.
- Marks the transaction/order AUTHORIZED only; the browser callback does not mark a payment CAPTURED.
- A repeated callback for the same payment is idempotent.
- A verified webhook remains authoritative for capture/failure status.

## Activation and remaining validation
- All Razorpay routes (customer initiation, callback verification, webhook and staff refund processing) are mounted only when `PAYMENTS_ENABLED=true`.
- Production config requires key ID, key secret and webhook secret together. Partial credentials fail startup.
- Compose reserves API-only environment fields for these secrets but leaves the flag false and sample credentials commented out.
- Customer storefront now initiates the server-side payment order, loads Razorpay Checkout.js, posts the callback signature to the authenticated verification endpoint and clearly reports AUTHORIZED separately from CAPTURED. The customer API proxy allowlist exposes only the Razorpay order-initiation and callback-verification paths; webhook paths are not proxied to browsers.
- Test-account end-to-end verification, webhook registration, settlement/refund reconciliation and finance sign-off remain outstanding. The feature flag remains false until those checks and provider onboarding are complete.
