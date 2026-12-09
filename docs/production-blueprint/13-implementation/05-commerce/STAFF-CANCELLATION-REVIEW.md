# Staff cancellation review

## Endpoints
- `GET /api/v1/admin/orders/cancellations`
- `POST /api/v1/admin/orders/cancellations/:requestId/decision`

Requires staff MFA and global `orders.cancellation.read/manage` permission. Support agents, Finance and platform administrators receive the permission through the reference seed.

## Decisions
- **Reject:** restores the order to the state recorded immediately before the cancellation request and marks the request REJECTED.
- **Approve, no payment attempt or failed/cancelled payment:** releases active stock reservations, marks the order CANCELLED and completes the request.
- **Approve, captured payment:** creates a full-order refund request and marks cancellation APPROVED, but leaves the order in CANCEL_REQUESTED until the provider confirms the refund.
- **Authorized/pending payment:** blocked until a payment void/closure workflow exists.
- **Consumed stock with an unpaid/failed payment:** blocked for controlled stock reversal; it is not silently returned to available inventory.

All order, stock, cancellation and refund-request changes are transactional and audited. No provider refund is issued by this endpoint.
