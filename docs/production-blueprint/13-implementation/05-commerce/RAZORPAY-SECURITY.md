# Razorpay security boundary

## Implemented
- Constant-time HMAC-SHA256 verifier for webhook signatures using the exact raw body bytes.
- Constant-time HMAC-SHA256 verifier for checkout order/payment callback signatures.
- Unit tests cover valid signatures, modified payloads, malformed signatures and missing secrets.

## Still required before enabling payments
- Create provider orders server-side from recalculated order totals.
- Preserve raw webhook bytes and verify the webhook signature before parsing or trusting event data.
- Persist provider event IDs before acknowledgement; enforce deduplication and idempotent state transitions.
- Reconcile provider API state and settlement reports; browser redirects alone never mark a payment captured.
- Implement refund creation and partial-refund reconciliation with approval controls.
- Keep test and live credentials separate and configure webhook secrets only in the deployment secret manager.
- Complete provider account, fee, tax and legal checks before production activation.
