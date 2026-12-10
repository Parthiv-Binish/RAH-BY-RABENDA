# Operations and warehouse workspace

**Status:** Core operational APIs, staff queues and mutation workflows implemented and merged. Final acceptance still requires authenticated warehouse-role UAT and production operational evidence.

## Delivered

- Protected operations proxy and server-side permission checks.
- Read queues for orders, support, shipments, returns, cancellations, warehouse stock, transfers, cycle counts, procurement and goods receipts.
- Append-only stock ledger and idempotent adjustments with reason codes and committed-stock guards.
- Warehouse transfers with scoped source/destination authorization, separate dispatch/receipt operators, ledger movements and audit events.
- Cycle counts with captured stock-balance versions, variance reasons, independent approval and stale-snapshot rejection.
- Purchase orders with multi-SKU creation, idempotency, maker-checker approval and partial goods receipts.
- Goods-receipt QC with independent inspector and per-SKU accepted/rejected quantities; only accepted quantities become sellable.
- Staff forms for adjustments, transfer dispatch/receipt, physical counts, count approval, PO approval and receipt QC.
- Customer care workflows for support acknowledgement/replies/status, return decisions/receipt/inspection and cancellation decisions.
- Manual shipment creation and controlled status events; duplicate shipment prevention is enforced.
- Refund approval and separate provider processing with the payment-enabled guard.

## Remaining acceptance checks

- Run database-backed concurrency/retry tests for warehouse mutations and last-unit inventory contention where not already covered by CI.
- Verify scoped roles, maker-checker separation, audit history and failure recovery with provisioned staff accounts.
- Complete warehouse, procurement, fulfilment, returns and support UAT; document operational runbooks and escalation ownership.
- Deploy reservation-expiry and cleanup workers with monitoring and alerting.

Razorpay remains disabled. No courier integration is included. Production data, supplier records and physical stock must come from approved business sources.
