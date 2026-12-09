# Customer order cancellation request

## Endpoint
`POST /api/v1/orders/:orderId/cancel-request`

Requires customer authentication and an `Idempotency-Key`. Accepts a controlled reason code and optional note.

- The order is locked and ownership is verified.
- Only orders whose current state can transition to `CANCEL_REQUESTED` are accepted.
- One active cancellation request per order is enforced by a partial unique index.
- The request and order status transition are written in one transaction.
- A repeated request with the same idempotency key replays the response.

## Important boundaries
Submitting a request does not automatically cancel the order, release stock, void an authorization or refund a captured payment. A staff cancellation-review workflow must approve/reject the request and coordinate stock/payment actions. For captured payments, refund completion must wait for a verified provider refund result.
