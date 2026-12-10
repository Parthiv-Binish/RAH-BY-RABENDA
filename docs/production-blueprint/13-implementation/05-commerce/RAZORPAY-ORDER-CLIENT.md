# Razorpay order API client

Server-only adapter for creating Razorpay Orders using Basic authentication and integer INR paise.

## Contract
- Requires both `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; configuration validation rejects a partial pair.
- Accepts a positive safe integer amount in paise and a receipt of at most 40 characters.
- Sends currency `INR`, server-generated receipt and optional internal notes to Razorpay.
- Uses a 10-second request timeout.
- Validates the provider response and rejects mismatched amount/currency.
- Does not log credentials or provider authorization headers.
- Provider errors are converted to bounded application errors.

## Integration status
The client is wired to `POST /api/v1/payments/razorpay/orders/:orderId`. That route recalculates the payable amount from the persisted order, verifies customer ownership and active stock reservations, claims an idempotency key, and returns only the public key ID plus provider/internal order identifiers and amount. Pending provider orders can be reused safely; failed/cancelled retries are governed by the bounded payment-attempt policy.

The client has not been exercised against a real Razorpay test account in this environment. Customer-facing Razorpay Checkout SDK/UI and provider test-mode end-to-end verification remain pending. Live credentials and activation remain deferred.
