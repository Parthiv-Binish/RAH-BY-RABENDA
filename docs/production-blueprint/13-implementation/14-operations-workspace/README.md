# Phase 64 — operations workspace

**Status:** Read-only operational queue dashboard implemented; write workflows remain deliberately disabled in this UI until each queue has dedicated form validation and UAT.

## Delivered

- Added a protected same-origin operations proxy for API routes under `/api/v1/admin/*`.
- Proxy requires a refreshed server-side staff session, forwards access tokens server-to-server, validates origin for state-changing requests, restricts path segments, limits bodies to 1 MiB, disables caching and requires an HTTPS API origin in production.
- Added `/admin/operations` with API-authorized read-only queues for:
  - Orders and payment/fulfilment state.
  - Customer support tickets and grievance SLA overdue indicators.
  - Shipments and tracking metadata.
  - Open return requests.
  - Open cancellation requests.
- Added navigation between catalogue and operations workspaces.
- Each queue loads independently. A permission failure or unavailable module does not grant access or block the other queues.

## Remaining operations UI

- Order detail, controlled status transitions and fulfilment packing checklist.
- Support ticket detail, acknowledgement, customer reply and status resolution with SLA safeguards.
- Shipment creation and carrier status update workflow.
- Cancellation decision workflow with refund/payment state reconciliation.
- Return decision, receipt, inspection and disposition screens.
- Refund approval and processing UI; payment provider remains disabled until explicitly configured.
- Privacy request/grievance case dashboard with identity verification and retention exceptions.
- Audit timeline, role-aware navigation and staff assignment.

## Verification and release gates

- Run CI migrations, seeds, lint, typecheck, tests and production build.
- Validate proxy origin/path/body limits and upstream failure behavior.
- Run queue UAT with role-specific staff accounts; verify 401/403/503 handling and no customer PII leakage.
- Do not enable any destructive or financial operation until dedicated confirmation, idempotency, maker-checker and audit requirements are tested.

Razorpay remains disabled. No external courier integration is activated. This dashboard is not a production launch approval.
