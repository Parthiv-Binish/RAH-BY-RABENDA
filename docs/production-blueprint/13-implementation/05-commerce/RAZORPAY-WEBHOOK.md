# Razorpay webhook receiver

## Endpoint
`POST /api/v1/payments/razorpay/webhook`

## Security and processing
- Uses the exact raw JSON request bytes for HMAC-SHA256 signature verification.
- Requires `x-razorpay-signature` and `x-razorpay-event-id` headers.
- Uses a dedicated `RAZORPAY_WEBHOOK_SECRET`; this is separate from the checkout key secret.
- Rejects missing secrets, malformed payloads, invalid signatures, and oversized bodies.
- Serializes duplicate deliveries using a transaction-scoped advisory lock and the provider event ID.
- Matches payment events to a server-created RAZORPAY payment transaction by provider order ID.
- Checks INR currency and exact amount in paise before changing payment state.
- Updates payment transaction and order payment status in one database transaction.
- Stores verified event receipts as immutable records; unmatched or inapplicable events are recorded as ignored, mismatched amounts as failed.

## Supported events
- `payment.authorized`
- `payment.captured`
- `payment.failed`

## Important limitations
- A payment transaction must already exist before a webhook can update an order. The order-placement and Razorpay order-creation flow is still pending.
- This receiver does not create provider orders, initiate refunds, or trigger inventory consumption.
- Configure the webhook URL and secret in the Razorpay dashboard only after deploying the API over HTTPS.
- Use Razorpay test mode and signed test events before enabling live payments.
