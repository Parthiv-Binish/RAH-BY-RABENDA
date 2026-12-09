# Staff return approval, receipt and inspection

## Endpoints
- `GET /api/v1/admin/returns`
- `POST /api/v1/admin/returns/:returnRequestId/decision`
- `POST /api/v1/admin/returns/:returnRequestId/receive`
- `POST /api/v1/admin/returns/:returnRequestId/inspect`

Requires staff MFA and `orders.return.read/manage` permission.

## Workflow
1. Support/Finance reviews a REQUESTED return and approves or rejects it.
2. Warehouse staff mark an approved package RECEIVED.
3. Warehouse staff inspect every return item exactly once and assign PASS/FAIL/CONDITIONAL plus RESTOCK/QUARANTINE/REPAIR/WRITE_OFF disposition.
4. Stock is returned to sellable inventory, blocked for quarantine/repair, or recorded as a write-off through append-only stock ledger entries.
5. For PASS items paid through Razorpay, the system calculates the proportional line refund in integer paise and creates a refund request for Finance approval.
6. The return moves to COMPLETED only after a verified successful refund webhook/provider response. Manual payment methods remain in INSPECTED for Finance handling.

One consolidated return request is supported per order in this iteration. The return window and product-specific eligibility are not automatically enforced; staff must check the published policy. Courier pickup/label integration is not configured.
