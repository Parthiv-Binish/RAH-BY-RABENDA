# Inventory visibility and replenishment

**Status:** Warehouse-scoped inventory read APIs, stock operations, and configurable replenishment policies are implemented. Live warehouse data and role UAT remain open.

## Delivered

- Staff API routes under `/api/v1/admin/inventory`.
- `GET /balances` returns product/SKU and warehouse balances, including on-hand, reserved, blocked, available, version and last update.
- `GET /ledger` returns append-only stock movement history with movement type, deltas, reference, reason, unit cost and timestamp.
- `PUT /replenishment-policy` lets an authorised warehouse manager configure or clear a reorder point and suggested quantity for a variant at a warehouse. Changes are audited.
- Low-stock status is based only on the configured reorder point. No default threshold is assumed.
- Warehouse stock adjustment, transfer dispatch/receipt and cycle-count workflows are implemented with permission checks, idempotency, concurrency controls and audit entries.
- Operations workspace exposes stock balances and per-warehouse replenishment policy controls.

## Remaining verification and business configuration

- Assign and verify warehouse-scoped staff roles against actual warehouse operations.
- Configure SKU/warehouse reorder points and suggested quantities using approved procurement policy.
- Verify physical receipts, transfers, cycle counts and variances against source documents.
- Complete inventory reconciliation reports and finance/COGS integration.
- Validate production concurrency, retry and idempotency behaviour against real warehouse workflows.

## Safety

All stock mutations must use transactional ledger-backed workflows; do not edit `stock_balances` directly. Reorder values remain unset until an authorised manager configures them. No physical stock quantities or supplier lead times are assumed.
