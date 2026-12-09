# Razorpay customer payment initiation

## Initiation endpoint
`POST /api/v1/payments/razorpay/orders/:orderId`

- Requires customer authentication and an `Idempotency-Key`.
- Verifies the order belongs to the customer and remains in PLACED/PENDING state.
- Requires all order stock reservations to remain active and extends their expiry while payment is initiated.
- Creates or reuses the order's single Razorpay payment transaction.
- Creates the Razorpay provider order server-side using the secret key.
- Returns only the public key ID, Razorpay order ID, amount in paise, currency and internal identifiers.
- Never returns or logs the key secret.

A second payment attempt is not created automatically when the first transaction is failed or otherwise terminal. Retry policy and multiple payment attempts need a dedicated payment-attempt model.

## Checkout callback verification
`POST /api/v1/payments/razorpay/verify`

- Verifies the Razorpay checkout HMAC signature server-side.
- Matches provider order ID to the signed-in customer's internal order and payment transaction.
- Marks the transaction/order AUTHORIZED only; the browser callback does not mark a payment CAPTURED.
- A repeated callback for the same payment is idempotent.
- A verified webhook remains authoritative for capture/failure status.

## Configuration
Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` together, using test credentials first. Live credentials and production activation are not configured by this change.
