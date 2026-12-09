# Razorpay refund webhook handling

The raw-body signed webhook receiver now also accepts:
- `refund.processed`
- `refund.failed`

Refund events are matched to an in-flight refund request using the provider payment ID and exact amount. The handler:
- Verifies signature and provider event ID before any database write.
- Serializes duplicate event IDs.
- Updates refund request, payment transaction and order payment status in one transaction.
- On a fully processed order-cancellation refund, returns consumed stock through idempotent stock-ledger RETURN movements, releases any remaining active reservations, completes the cancellation request and moves the order to CANCELLED.
- On a failed refund, marks the request FAILED and restores payment transaction status to CAPTURED.
- Records a customer-safe order event and immutable webhook receipt.

If the refund event cannot be matched, it is recorded as ignored for manual reconciliation. Provider event receipts remain immutable.
