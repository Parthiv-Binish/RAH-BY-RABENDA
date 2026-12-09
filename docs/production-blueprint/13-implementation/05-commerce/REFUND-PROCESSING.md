# Approved Razorpay refund processing

## Endpoints
- `GET /api/v1/admin/refunds`
- `POST /api/v1/admin/refunds/:refundRequestId/approve`
- `POST /api/v1/admin/refunds/:refundRequestId/process`

All endpoints require staff MFA and the existing `orders.refund.approve` permission, granted to Finance and platform administrators.

## Safety
- Only REQUESTED refunds can be approved.
- Only APPROVED refunds can be submitted to Razorpay.
- Provider payment ID and captured payment state are required.
- Refund amount must be a safe integer in paise and cannot exceed the order/payment amount.
- Only one refund attempt is allowed per payment transaction by this workflow.
- Provider credentials are server-side only.
- Network/5xx ambiguity leaves the request PROCESSING and requires provider reconciliation; it is never retried automatically.
- Provider `pending` responses remain PROCESSING.
- Provider `processed` responses mark the refund/payment complete.
- A definitive provider rejection marks the request FAILED and restores the payment transaction to CAPTURED.

For a fully refunded approved order-cancellation request, consumed stock is returned through an append-only RETURN stock-ledger movement, active reservations are released, and the order moves to CANCELLED. Restock ledger idempotency prevents the same reservation from being restocked twice.

## Important
Refund completion is based on a validated provider response. If the provider response is ambiguous or finalization fails after provider success, reconcile in the Razorpay dashboard before taking further action. No automatic retry is allowed in that state.
