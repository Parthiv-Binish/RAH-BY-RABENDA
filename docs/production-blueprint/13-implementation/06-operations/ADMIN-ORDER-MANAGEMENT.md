# Staff order management API

## Endpoints
- `GET /api/v1/admin/orders?status=...`
- `GET /api/v1/admin/orders/:orderId`
- `PATCH /api/v1/admin/orders/:orderId/status`

Requires staff MFA and global `orders.read/manage` permissions.

- Queue filters by order state and returns totals, payment/fulfilment status and item count.
- Detail returns item, price/tax, address, payment, shipment and full internal event snapshots for authorized staff.
- Status changes use the shared order state machine and append immutable events.
- Confirming an order requires captured payment.
- Shipment milestones must be changed through the shipment API, cancellation through the cancellation workflow, and refunds through Finance; this endpoint does not bypass those controls.
