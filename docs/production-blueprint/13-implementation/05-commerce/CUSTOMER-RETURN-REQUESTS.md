# Customer return requests

## Endpoint
`POST /api/v1/orders/:orderId/returns`

Requires customer authentication and an `Idempotency-Key`. The customer order-history UI shows the remaining returnable quantity for each line, lets the customer select any quantity from zero up to that remaining amount, and submits selected order item IDs, quantities and a controlled reason. The detail API returns the item quantities on prior return requests so the UI can mirror the server's remaining-quantity calculation.

- Only orders in DELIVERED state with CAPTURED or PARTIALLY_REFUNDED payment status are accepted.
- Every item must belong to the order.
- Requested quantity cannot exceed the original quantity minus quantities already requested/approved/received/completed on prior non-rejected returns.
- The return request, return-item rows and order timeline event are written in one transaction.
- The request is idempotent.

## Policy boundary
No return window, product-specific exclusion, pickup fee or refund percentage is invented. Staff must validate eligibility against the approved published return policy. This endpoint does not approve the return, arrange pickup, inspect goods, restock inventory or issue a refund.
