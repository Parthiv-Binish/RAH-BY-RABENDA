# Transactional order creation service

`createOrderFromValidatedCheckout` is the database transaction boundary for converting a validated checkout into an order.

## Transaction responsibilities
- Recompute totals from line inputs using integer INR paise.
- Verify every cart line has a matching stock reservation request.
- Insert the order and immutable item snapshots.
- Insert shipping and billing address snapshots.
- Reserve stock through the stock ledger/reservation service.
- Append the initial `ORDER_PLACED` event.
- Convert the active cart only after all preceding writes succeed.

The caller owns the database transaction. It must call BEGIN before invoking the service and commit only after the function returns. Any error must roll back order rows, address snapshots, stock reservation/ledger rows and cart state together.

## Important
This service accepts only already validated values. It does not trust browser totals, calculate GST, quote shipping, choose a warehouse, or initiate payment. Those must be completed by the checkout orchestrator before this service is called. The HTTP place-order route and idempotency orchestration remain pending.
