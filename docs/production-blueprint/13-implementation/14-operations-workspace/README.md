# Phase 64 — operations and warehouse workspace

**Status:** Operational API foundations and controlled warehouse staff actions implemented on the operations workstream branch. Full production release remains gated on CI, PostgreSQL concurrency tests, role-based UAT and completing the remaining list/detail screens.

## Delivered

- Protected same-origin operations proxy and MFA-backed API authorization.
- Existing read-only staff queues for orders, support, shipments, returns, cancellations and warehouse stock.
- Append-only inventory ledger with idempotent stock adjustments and reason codes.
- Warehouse transfers with scoped source/destination authorization, dispatch/receipt state checks, ledger movements and maker-checker dispatch.
- Cycle counts with captured stock-balance versions, mandatory variance reasons, independent approval and stale-snapshot rejection.
- Purchase order creation, maker-checker approval and PO-scoped goods receipt recording.
- Goods receipt quality inspection; only accepted quantities become on-hand stock, while rejected quantities remain out of sellable inventory.
- Idempotency keys and request fingerprints for stock adjustments, transfers, cycle counts, purchase orders and goods receipts.
- Transactional writes and audit log entries for the implemented operational state changes.
- Staff UI forms for warehouse adjustments, transfer draft creation/dispatch and cycle count submission.

## Existing operational modules reused

- Order lifecycle and fulfilment APIs.
- Cancellation decision APIs.
- Return inspection and refund-link workflows.
- Support ticket acknowledgement, messaging and status management.
- Shipment metadata APIs; no courier provider is connected.

## Remaining release work

- Add complete list/detail/action screens for transfers, cycle counts, purchase orders and goods receipts, including independent approval and receiving views.
- Add database-backed integration tests for concurrent last-unit adjustments, duplicate idempotency requests, transfer dispatch/receipt and stale cycle-count approval.
- Validate warehouse-scoped staff roles, maker-checker separation, audit history and failure/retry behavior against disposable PostgreSQL.
- Run the full CI pipeline (migrations, seeds, lint, typecheck, tests and production build).
- Perform staff UAT and operational runbook sign-off.

Razorpay remains disabled. No courier integration is included. This workstream does not authorize production launch by itself.
