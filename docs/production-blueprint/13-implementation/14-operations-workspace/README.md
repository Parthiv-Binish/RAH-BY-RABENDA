# Phase 64 — operations and warehouse workspace

**Status:** Core operational API workflows and staff action/approval queues implemented on the isolated operations branch. Database migrations and seeds have passed against disposable PostgreSQL in CI. Final acceptance remains gated on the latest lint, typecheck, tests and production build, plus warehouse-role UAT.

## Delivered

- Protected same-origin operations proxy and permission-checked API authorization.
- Existing read queues for orders, support, shipments, returns, cancellations and warehouse stock.
- Append-only inventory ledger and idempotent stock adjustments with reason codes and committed-stock guards.
- Warehouse transfers with scoped source/destination authorization, dispatch/receipt state checks, independent dispatch and receipt operators, ledger movements and audit events.
- Cycle counts with captured stock-balance versions, mandatory variance reasons, independent approval and stale-snapshot rejection.
- Purchase order creation, idempotency, maker-checker approval and PO-scoped goods receipt recording.
- Goods receipt QC with independent inspector, per-SKU accepted/rejected quantities and rejection reasons; only accepted quantities become sellable stock.
- Idempotency keys and request fingerprints for adjustments, transfers, cycle counts, purchase orders and goods receipts.
- Staff forms for stock adjustments, transfer draft creation/dispatch, physical count submission, transfer receiving, count approval, PO approval and receipt QC.
- Scoped GET queues for transfers and cycle counts; procurement and goods receipt queues.
- Transactional writes and audit log entries for the implemented operational state changes.

## Existing operational modules reused

- Reservation expiry and stock reservation lifecycle.
- Order lifecycle and fulfilment APIs.
- Cancellation decision APIs.
- Return inspection and refund-link workflows.
- Support ticket acknowledgement, messaging and status management.
- Shipment metadata APIs; no courier provider is connected.

## Remaining acceptance checks

- Latest CI must pass lint, typecheck, tests and production build after the final UI/API changes.
- Add or run database-backed integration tests for concurrent last-unit adjustments, duplicate idempotency requests, transfer dispatch/receipt and stale cycle-count approval; the current added API tests primarily validate request schemas.
- Verify warehouse-scoped staff roles, maker-checker separation, audit history and failure/retry behavior with provisioned staff accounts.
- Complete operational UAT and runbook sign-off.
- Confirm production Neon migration application only through the approved deployment process; CI uses disposable PostgreSQL and does not prove production database readiness.

Razorpay remains disabled. No courier integration is included. This workstream does not authorize production launch by itself.
