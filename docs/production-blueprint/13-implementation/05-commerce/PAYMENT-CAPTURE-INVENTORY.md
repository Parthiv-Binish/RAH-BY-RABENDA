# Payment capture and inventory consumption

The Razorpay `payment.captured` webhook now coordinates payment state with stock reservation consumption inside the same database transaction.

- Payment transaction and order payment status are updated only after signature, provider order ID, INR currency and amount validation.
- The webhook checks reservation counts against order line counts.
- If every reservation is active, all reservations are consumed through the inventory ledger before the order advances to CONFIRMED.
- If every reservation is already consumed, the event is treated idempotently.
- If reservations expired, were released, or are incomplete, the payment remains CAPTURED but the order moves to ON_HOLD when the state machine allows it; an immutable event records the manual fulfilment review requirement.
- A repeated captured event does not consume stock twice.

All changes share the webhook transaction. If inventory consumption fails, the payment update and webhook receipt roll back together so the provider can retry.
