# Workflows and State Machines

## Product and sourcing
Draft product -> category/attributes -> variants/SKU/barcode -> source strategy -> tax/media/pricing -> content review -> publish. Source strategy supports own production, supplier purchase or mixed.

## Procurement
Supplier onboarding -> PO draft -> approval -> dispatch -> goods receipt -> quantity/QC inspection -> accepted/rejected posting -> invoice match -> payment approval -> reconciliation. Rejected goods never become sellable stock without disposition.

## Manufacturing
Production order -> BOM/material reservation -> WIP -> batch completion -> QC -> accepted/rejected output -> finished goods ledger. Record consumption, wastage and batch traceability.

## Checkout
Browse -> select variant -> cart -> server reprice -> address/PIN -> serviceability -> tax/shipping quote -> stock reservation -> payment/COD policy -> verification -> order confirmation -> notifications. Expired/failed checkout releases reservation. Never trust client totals.

## Payment state
CREATED -> PENDING -> AUTHORIZED/CAPTURED -> SETTLED when provider confirms. Exceptions: FAILED, CANCELLED, EXPIRED, REFUND_PENDING, PARTIALLY_REFUNDED, REFUNDED, DISPUTED. Provider IDs, idempotency and reconciliation required.

## Order state
PLACED -> CONFIRMED -> PROCESSING -> PACKED -> SHIPPED -> OUT_FOR_DELIVERY -> DELIVERED. Exceptions: ON_HOLD, CANCEL_REQUESTED, CANCELLED, DELIVERY_FAILED, RTO_INITIATED, RTO_RECEIVED. Multiple shipments and partial fulfilment supported. Payment/order/fulfilment/return states are separate.

## Inventory
Every receipt, sale, reservation, release, return, transfer, adjustment and write-off creates ledger movement. Reservation is atomic. Idempotency prevents duplicate movement. Physical variance needs reason and approval.

## POS
Cashier login -> open shift -> scan/search -> variant validation -> optional customer -> central promotion/tax -> tender -> sale commit -> stock deduction -> receipt -> CRM association -> close/reconcile. First release online-only; offline POS needs its own queue/conflict/reconciliation design.

## Returns/exchanges
Request -> eligibility -> reason/evidence -> approval -> pickup/drop-off -> receipt/QC -> restock/quarantine/write-off -> refund or linked exchange order -> notification. Partial returns/refunds supported.

## Campaign lifecycle
DRAFT -> VALIDATION -> PENDING_APPROVAL -> SCHEDULED -> ACTIVE -> PAUSED/COMPLETED/CANCELLED. Validate timezone, targets, channels, stock, stacking, margin floor, limits, segment and assets. Emergency pause stops promotion evaluation. Version and audit all changes.

## CMS/banner
Draft -> asset validation -> desktop/mobile preview -> approval -> schedule/publish -> cache revalidation -> live verification -> rollback.

## Identity/address
Register -> contact verification -> profile -> multiple addresses -> PIN lookup -> locality selection -> serviceability. Order address snapshots never mutate.

## OTP/password recovery
Request -> rate limit -> purpose-bound challenge -> deliver -> verify expiry/attempts -> consume once -> login/reset -> security notification. Generic responses prevent account enumeration.

## WhatsApp/support
Verify webhook -> deduplicate -> map customer -> conversation -> assignment -> approved automation -> human handoff -> delivery/outcome record.

## Incident
Detect -> classify -> incident commander -> mitigate/rollback/kill switch -> communicate -> preserve evidence -> restore -> reconcile -> postmortem.
