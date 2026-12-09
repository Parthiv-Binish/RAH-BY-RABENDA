# Customer grievance ticket intake and SLA tracking

## Customer API
All endpoints require a valid customer OIDC identity and resolve the customer record server-side.

- `POST /api/v1/customer/support/tickets` — create a grievance/support ticket. Requires an `Idempotency-Key` header.
- `GET /api/v1/customer/support/tickets?limit=20` — list the authenticated customer's tickets.
- `GET /api/v1/customer/support/tickets/:ticketId` — retrieve a ticket and customer-visible messages.

Ticket creation validates the related order belongs to the authenticated customer, creates a unique ticket number, stores the customer's message, writes an audit event without copying complaint text into audit metadata, and returns a copy of the recorded complaint.

## SLA data
The support ticket record stores:
- `received_at` — receipt timestamp.
- `acknowledgement_due_at` — receipt plus 48 hours.
- `acknowledged_at` — to be set by an authorised grievance/support agent.
- `resolution_due_at` — receipt plus one calendar month.
- `resolved_at` — resolution timestamp.
- `customer_copy_provided_at` — records that the submitted complaint copy was returned to the customer in the API response.

The customer-facing receipt and complaint copy are immediate. They do **not** replace the required grievance-officer acknowledgement. The staff queue, acknowledgement, staff message and resolution-status APIs are now implemented. Outbound email/SMS delivery, named grievance officer contacts and real SLA staffing/escalation remain separate release tasks.

## Privacy and security
- Customers can only list/read their own tickets.
- Internal notes are never returned by customer ticket detail.
- Related order IDs are ownership-checked.
- Complaint bodies are stored only in support messages, not audit JSON or application logs.
- Ticket creation is idempotent for 24 hours.
- Staff permissions use the existing `support.ticket.read` and `support.ticket.manage` permission codes.

## Launch requirements
- Configure a named grievance officer and published email, phone and mobile contact details.
- Use the staff queue sorted by acknowledgement/resolution due time and overdue state.
- Use staff acknowledgement/response and resolution actions with audit trails.
- Configure a reliable email/SMS delivery provider and preserve delivery evidence, or otherwise confirm the legally acceptable acknowledgement channel.
- Operationalise 48-hour acknowledgement and one-month redressal with escalation coverage, holidays and on-call ownership.
