# Phase 7 — Inventory and operations

## Implemented
- Warehouse-scoped stock balance with on-hand, reserved, blocked and generated available quantity.
- Append-only stock movement ledger with idempotency keys and separate quantity/reservation/block deltas.
- Time-limited order stock reservations.
- Warehouse transfer and stock-count schema.
- Transactional stock reservation helper that locks through conditional balance updates and fails the caller's transaction when any line is short.
- RLS enabled and browser table grants revoked.

## Rules
- Stock is tracked at variant/SKU and warehouse level.
- Available = on-hand − reserved − blocked.
- Never mutate the ledger; corrections are compensating movements.
- Checkout must reserve all lines in one transaction and roll back the entire reservation if any SKU is short.
- Reservation expiry, consumption and release must be idempotent.
- A physical count variance requires reason and approval before a ledger adjustment.

## Pending
- Reservation release/consume jobs and reconciliation reports.
- Goods receipt, purchase order, transfer, cycle-count and adjustment APIs.
- Multi-warehouse allocation policy and shipment integration.
- POS session/sale/return/cash reconciliation.
- Concurrency tests against PostgreSQL for last-unit contention and duplicate reservation events.
