# Phase 65 — inventory visibility

**Status:** Read-only inventory API and staff dashboard panel implemented; warehouse-scoped role UAT remains open.

## Delivered

- Security correction: staff permission guards now invoke OIDC bearer-token verification before evaluating MFA, active staff status and RBAC grants. Added regression tests proving missing bearer tokens are rejected and an unconfigured OIDC provider fails closed.

- Added staff API routes under `/api/v1/admin/inventory`.
- `GET /balances` returns product/SKU and warehouse stock balances, including on-hand, reserved, blocked, available, version, last update and a low-stock indicator (available quantity at or below five).
- `GET /ledger` returns append-only stock movement history with movement type, deltas, reference, reason, unit cost and timestamp.
- Both endpoints require the existing `inventory.read` permission. Requests with a warehouse ID are checked against that exact warehouse scope; unfiltered requests require a global grant.
- Registered the inventory routes in the API.
- Added stock balances to the read-only operations workspace. The API remains authoritative; the UI does not mutate stock.

## Remaining inventory workflows

- Warehouse selector backed by the staff member's active scoped grants.
- Stock receipt, controlled adjustment, block/unblock and write-off workflows with reason codes, idempotency keys, dual control where required, and append-only ledger entries.
- Inter-warehouse transfer creation, approval, dispatch and receipt with quantity reconciliation.
- Cycle-count creation, count capture, variance review and separate approval.
- Low-stock thresholds by SKU/warehouse and replenishment alerts.
- Inventory reconciliation reports and finance/COGS integration.
- Concurrency, retry, idempotency and negative-availability tests.

## Safety

No stock mutation endpoint is exposed by this phase. Do not edit `stock_balances` directly; all future inventory changes must append a ledger movement and update the balance projection transactionally. No real warehouse operations or physical stock values should be assumed populated.
