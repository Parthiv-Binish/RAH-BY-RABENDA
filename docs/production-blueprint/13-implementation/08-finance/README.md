# Phase 9 — Finance, returns and reconciliation

## Implemented
- Tax invoice and line-level HSN/GST snapshots; GST rates are not guessed or seeded.
- Return request, return item and inspection workflow.
- Credit note schema linked to invoice, return and refund records.
- Maker-checker credit note draft, rejection and issue workflow for succeeded refunds and issued invoices, with manually reviewed CGST/SGST/IGST/cess totals, copied invoice snapshots, unique active refund linkage and audit history. Rejected drafts retain their audit record and release the refund for a new draft. The workflow does not calculate GST or replace line-level tax/accountant validation.
- Provider settlement batch and transaction matching schema.
- Reconciliation run and variance item schema for payments, settlements, refunds, inventory, orders and POS cash.
- Double-entry journal header/line schema with immutable journal lines.
- POS cashier session open/close APIs and UI with store-scoped MFA access, opening cash movements, expected-vs-counted cash, mandatory variance reasons and independent manager review before closing a mismatched till.
- Read-only finance dashboard with issued-invoice and credit-note totals, journal register, and reconciliation run history, each behind dedicated server-side permissions.
- Journal posting helper validates integer minor units, debit/credit balance and idempotent payload hash before posting.
- RLS enabled and browser table grants revoked.

## Rules
- GST treatment, place of supply, HSN/SAC, invoice sequence and credit-note requirements must be validated by the finance owner/CA before production.
- Historical invoice and credit-note snapshots are immutable.
- Never mark a payment settled based only on a browser callback; reconcile provider settlement reports.
- Every journal must balance; corrections use reversal journals, not edits.
- Return inspection determines restock, quarantine, repair or write-off disposition.
- Refund and credit-note records must reconcile to the original payment/order.

## Pending
- Full line-level credit-note generation from confirmed return items, including HSN/SAC and item tax allocation. The current workflow issues aggregate credit notes only after manually reviewed tax components match a succeeded refund.
- Razorpay settlement import and payment/refund reconciliation adapters.
- Return eligibility policy, customer request/approval/pickup APIs and exchange flow.
- Accountant-reviewed GST rules, tax invoice numbering and accounting chart of accounts.
- Exception/variance resolution actions and finance dashboards beyond the read-only register remain pending. The dashboard does not post journals, issue tax invoices, or execute settlement reconciliation. Credit-note issuance is a separate maker-checker workflow and remains subject to accountant/legal review.
