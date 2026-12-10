# Phase 8 — CRM, communications and privacy

## Implemented
- Customer tags and dynamic segment definitions/membership.
- Support ticket, message, assignment and internal-note foundations.
- Approved communication template versions and campaign lifecycle/approval schema.
- Staff campaign workspace supports draft creation, approved channel-matched templates, active-segment selection by name and current membership count, future schedules, maker submission, independent approval and pause with audit history. Staff can preview current audience size and latest purpose/channel consent totals without exposing customer identities or sending messages. No delivery worker or outbound provider is enabled.
- Campaign delivery records retain the exact consent event and policy version used for eligibility.
- Append-only anonymous cookie preference evidence with necessary cookies always enabled and optional categories default false.
- Customer consent history and append-only grant/deny/withdrawal API.
- Purpose/channel validation and customer-owned consent lookup.
- Customer privacy request creation/list API with verification workflow status and append-only request events.
- Accessible sitewide cookie preference banner, reject/customize/accept controls, persistent settings control and privacy/cookie notice pages.
- No third-party analytics or marketing scripts are installed; optional trackers remain absent.
- RLS enabled and browser table grants revoked.

## Privacy invariants
- No optional analytics, personalization or marketing trackers are loaded before affirmative consent.
- Reject optional and accept all are equally accessible choices.
- Consent is purpose- and channel-specific, versioned, and can be withdrawn.
- A withdrawal creates a new event; historical consent evidence is not overwritten.
- Campaign delivery requires a current positive consent event for that exact channel and purpose.
- Internal support notes and sensitive CRM fields are not returned through customer APIs.
- Privacy requests are not auto-approved or auto-deleted; verify the requester and assess statutory retention/legal holds before action.
- Erasure cases support staff-only, audited dry-run deletion/anonymisation/processor-propagation preview records. Preview jobs are always marked `dry_run=true`; they do not mutate customer data or contact processors.

## Pending
- Configure customer identity provider and connect preference centre to authenticated consent APIs.
- Build CRM customer 360, support inbox, segment evaluator and campaign scheduling workers.
- Add suppression checks immediately before every message send, frequency caps and quiet hours.
- Configure official WhatsApp Business provider, email/SMS provider and DLT/template requirements.
- Replace all legal-page placeholders, confirm actual data map/vendors/retention and obtain counsel approval before launch.
- Implement policy-approved, non-dry-run deletion/anonymisation and processor propagation only after counsel confirms retention schedules, legal holds, processor inventory and irreversible deletion semantics. Current code intentionally stops at audited dry-run previews.
