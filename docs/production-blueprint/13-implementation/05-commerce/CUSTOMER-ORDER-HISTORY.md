# Customer order history API

## Endpoints
- `GET /api/v1/orders?limit=20&cursor=...`
- `GET /api/v1/orders/:orderId`

Both endpoints require a verified customer identity. Every query is scoped by the internal customer ID resolved from the OIDC issuer/subject; the client cannot supply a customer ID.

## List
- Cursor-based pagination, maximum 50 rows per page.
- Stable ordering by creation timestamp and order ID.
- Opaque base64url cursor validated as a timestamp + UUID.
- Returns order number, order/payment status, INR total and created date.

## Detail
- Returns saved item/price/tax snapshots and shipping/billing address snapshots.
- Returns a customer-safe event timeline without internal staff notes, payment secrets or webhook payloads.
- Orders belonging to another customer return 404.
