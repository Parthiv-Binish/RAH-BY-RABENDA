# Inventory visibility and control

**Status:** Read-only visibility plus controlled inventory mutation workflows are implemented across the inventory and operations modules. Production warehouse-role UAT remains open.

## Delivered

- Staff API routes under `/api/v1/admin/inventory`.
- `GET /balances` returns SKU/warehouse on-hand, reserved, blocked and available quantities, version, last update and low-stock indicator.
- `GET /ledger` returns append-only movement history with movement type, deltas, reference, reason, unit cost and timestamp.
- Both read endpoints require `inventory.read`; warehouse-scoped queries verify the exact warehouse grant, and unfiltered queries require a global grant.
- Staff permission guards verify OIDC bearer tokens, MFA context, active staff status and database-backed scoped permissions.
- Operations APIs support reason-coded idempotent adjustments, inter-warehouse transfer dispatch/receipt, cycle counts and separate variance approval.
- Procurement, purchase-order approval, partial goods receipt and QC handoff are connected to stock ledger updates; rejected quantities do not become sellable.
- Staff workspace exposes stock balances and the corresponding controlled operations queues/forms.

## Invariants

- Available quantity is derived from on-hand minus reserved minus blocked.
- Inventory changes use transactional ledger movements and balance projections; do not edit balance projections directly.
- Dispatch, receipt, cycle-count approval and goods-receipt inspection enforce role separation and snapshot/state checks.
- Idempotency and audit events protect retryable mutations.

## Remaining verification

- Warehouse selector and role-scoped UX refinements.
- Database-backed concurrency tests for last-unit adjustments, transfer receipt and stale cycle-count approval.
- Provisioned warehouse-role UAT, physical count reconciliation and operational runbook.
- Replenishment thresholds/alerts and finance/COGS reconciliation reporting remain separate enhancements.
