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

This client is not yet wired to customer payment initiation. A payment transaction and internal order must be created first, and the final payable amount must come from the approved tax and courier quote pipeline.
