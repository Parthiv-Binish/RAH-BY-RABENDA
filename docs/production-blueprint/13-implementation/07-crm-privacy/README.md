# Phase 8 — CRM, communications and privacy

## Implemented
- Customer tags and dynamic segment definitions/membership.
- Support ticket, message, assignment and internal-note foundations.
- Approved communication template versions and campaign lifecycle/approval schema.
- Campaign delivery records retain the exact consent event and policy version used for eligibility.
- Append-only anonymous cookie preference evidence with necessary cookies always enabled and optional categories default false.
- Customer consent history and append-only grant/deny/withdrawal API.
- Strict purpose/channel matching and customer-owned consent lookup.
- RLS enabled and browser table grants revoked.

## Privacy invariants
- No optional analytics, personalization or marketing trackers are loaded before affirmative consent.
- Reject optional and accept all are equally accessible choices.
- Consent is purpose- and channel-specific, versioned, and can be withdrawn.
- A withdrawal creates a new event; historical consent evidence is not overwritten.
- Campaign delivery requires a current positive consent event for that exact channel and purpose.
- Internal support notes and sensitive CRM fields are not returned through customer APIs.

## Pending
- Wire customer preference-centre UI to these APIs and add accessible cookie banner/settings.
- Build CRM customer 360, support inbox, segment evaluator and campaign scheduling workers.
- Add suppression checks immediately before every message send, frequency caps and quiet hours.
- Configure official WhatsApp Business provider, email/SMS provider and DLT/template requirements.
- Complete customer-facing privacy/cookie notices and counsel review before launch.
