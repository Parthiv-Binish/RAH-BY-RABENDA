# Privacy and Security Implementation Checklist

This checklist translates the legal requirements into engineering, UX and operational acceptance criteria.

## A. Discovery and governance
- [ ] Identify the legal entity, registered/principal address, support contact and privacy/grievance contact.
- [ ] Confirm operating model: own-inventory store, marketplace, intermediary/user-content host, or social-commerce redirect.
- [ ] Create a data inventory: data item, source, purpose, legal basis, system, vendor/recipient, country/location, retention and deletion method.
- [ ] Complete a data-flow diagram covering web/app, analytics, checkout, gateway, logistics, email/SMS/WhatsApp and support.
- [ ] Classify data and prohibit collection of unnecessary sensitive credentials.
- [ ] Maintain a legal register and review current Gazette amendments/commencement dates quarterly.
- [ ] Assign named owners for privacy, security, grievance handling, CERT-In response, finance and operations.

## B. Consent and preference service
- [ ] Implement a consent-preferences service with purpose-level choices and versioned notices.
- [ ] Ensure optional purposes are off until affirmative consent.
- [ ] Keep accept and reject actions equally clear and accessible.
- [ ] Store proof of consent: user/session reference, notice version, purpose, action, timestamp and source.
- [ ] Implement withdrawal that is as easy as giving consent.
- [ ] Propagate withdrawal to email/CRM/analytics/ad platforms and prevent future processing for that purpose.
- [ ] Keep a minimal audit/suppression record where legally justified.
- [ ] Do not use consent as a substitute for another required lawful basis.

## C. Cookie and tracker controls
- [ ] Inventory cookies, local storage, pixels, SDKs and server-side tags in production and staging.
- [ ] Classify each by purpose and document provider, domain, lifespan, data and transfer destination.
- [ ] Block optional analytics/advertising scripts before consent (including tag-manager triggers).
- [ ] Implement Accept optional / Reject optional / Manage preferences.
- [ ] Provide persistent Cookie settings link on every page.
- [ ] Test reject path with browser devtools and automated network inspection.
- [ ] Test withdrawal clears/stops accessible optional identifiers and updates vendor systems.
- [ ] Use Secure, HttpOnly where applicable, SameSite, scoped Domain/Path and appropriate expiry.
- [ ] Re-scan after vendor, theme, plugin or tag changes.

## D. Privacy rights and grievance workflow
- [ ] Publish how a user can request access/summary, correction, erasure, withdraw consent and complain.
- [ ] Verify identity proportionately; do not request excessive documents.
- [ ] Create a case/ticket register with received date, request type, owner, status, due date and outcome.
- [ ] Authenticate and route requests to all relevant systems/processors.
- [ ] Provide a reasoned response and escalation route within applicable legal timelines.
- [ ] Support account deletion while preserving only records required by law or legitimate documented obligations.
- [ ] Keep a clear grievance contact and customer-care path on the website and in policy pages.

## E. Security baseline
- [ ] Enforce HTTPS/TLS and HSTS after validating all subdomains.
- [ ] Encrypt backups and sensitive data at rest; manage keys separately.
- [ ] MFA for admin, hosting, source control, payment and support consoles.
- [ ] Least privilege, role-based access and periodic access reviews.
- [ ] Store secrets only in managed environment secrets; never commit keys, tokens or production data.
- [ ] Use secure password hashing, rate limits, brute-force protection and secure session handling.
- [ ] Validate inputs; protect against XSS, CSRF, SQL injection, SSRF, IDOR and file-upload abuse.
- [ ] Apply dependency scanning, patching, code review, SAST/DAST and periodic penetration testing.
- [ ] Backups with restore tests; documented RPO/RTO.
- [ ] Log admin access and security events; redact passwords, tokens, payment data and unnecessary PII.
- [ ] Maintain CERT-In-required secure rolling 180-day ICT logs within Indian jurisdiction where applicable; synchronise clocks to NIC/NPL-traceable NTP.
- [ ] Confirm hosting-region and backup locations with cloud vendors; contractually allocate incident notification and cooperation.

## F. Incident response
- [ ] Maintain an incident severity matrix and 24/7 escalation route proportionate to business scale.
- [ ] Record first-noticed time and source accurately.
- [ ] Triage CERT-In Annexure I applicability and six-hour reporting requirement.
- [ ] Notify affected processors/vendors and require rapid cooperation.
- [ ] Preserve relevant logs/evidence securely; maintain chain of custody.
- [ ] Prepare DPDP Board/data-principal breach notification workflow for applicable commencement.
- [ ] Prepare customer communications and regulator/legal escalation templates.
- [ ] Conduct tabletop exercise at least annually and after material architecture changes.

## G. Commerce and payments
- [ ] Use a reputable authorised payment gateway/aggregator; prefer hosted checkout/tokenisation.
- [ ] Never store CVV, UPI PIN, OTP, or full card credentials.
- [ ] Verify payment webhook signatures and make order processing idempotent.
- [ ] Reconcile payment, refund and settlement records.
- [ ] Display legal seller identity, total price, tax/charges, delivery, cancellation, returns and refund terms.
- [ ] Publish grievance and customer-care contacts.
- [ ] Validate packaged-commodity and product-specific declarations before publishing listings.
- [ ] Obtain CA/legal review for GST, invoicing and e-commerce obligations.

## H. Release acceptance tests
- [ ] Fresh browser: optional trackers do not fire before consent.
- [ ] Reject optional: only necessary cookies remain.
- [ ] Accept analytics only: advertising pixels remain blocked.
- [ ] Withdraw consent: future events stop and preference persists.
- [ ] Privacy request: case can be received, assigned, tracked and closed.
- [ ] Account deletion: operational systems and processors are addressed; legal retention is documented.
- [ ] Security: no secrets or payment credentials in logs, URLs, analytics or source control.
- [ ] Incident drill: correct owner, timestamp, evidence and CERT-In escalation are demonstrated.
- [ ] All customer-facing legal pages reviewed and approved.
- [ ] No unresolved critical/high security findings at launch.

## I. Suggested data model (adapt to selected stack)

### consent_records
- id (UUID, primary key)
- subject_ref (pseudonymous account/session reference)
- purpose_key
- status (granted / denied / withdrawn)
- notice_version
- captured_at
- source (web / app / checkout / account settings)
- withdrawn_at (nullable)
- metadata (minimal, non-sensitive JSON)

### cookie_preferences
- id (UUID, primary key)
- visitor_ref (random first-party identifier)
- necessary_enabled (true)
- analytics_enabled (false by default)
- advertising_enabled (false by default)
- preferences_enabled (false by default)
- policy_version
- updated_at
- expires_at

### privacy_requests
- id (UUID, primary key)
- requester_ref
- request_type
- received_at
- status
- assigned_to
- due_at
- resolved_at
- resolution_note (avoid unnecessary personal data)

### security_incidents
- id (UUID, primary key)
- detected_at
- first_noticed_at
- category
- severity
- affected_systems
- CERT_In_report_required
- reported_at
- owner
- evidence_location (restricted reference, not public URL)
- closure_at

**Database safeguards:** encrypt sensitive fields where appropriate, restrict table access, audit changes, avoid storing raw identity documents, apply retention/deletion jobs and ensure backups follow deletion/legal-hold policy.

## J. Deployment gate
A release is blocked until sections A–H have named owners and evidence. Legal text must match the real production data flows and business model; a generic template is not sufficient for launch.

## Current engineering implementation — 10 December 2026

This section records implementation evidence in the application repository; it is not a legal compliance certification.

### Implemented in the application

- Customer cookie preferences are stored as append-only server receipts keyed by a SHA-256 hash of a random first-party visitor identifier. The API can restore the latest receipt; the storefront keeps optional categories disabled unless a version-matched preference is found.
- Purpose- and channel-specific account consent is recorded separately in `consent_events` (marketing email/SMS/WhatsApp, analytics and personalization), with grant/deny/withdrawal decisions and notice version. The customer privacy-preferences page now reads saved choices and exposes separate controls for each purpose/channel; writes remain disabled until `NEXT_PUBLIC_CUSTOMER_CONSENT_POLICY_VERSION` is set to a legally approved notice version. The API independently requires the matching `CUSTOMER_CONSENT_POLICY_VERSION`, so bypassing the UI cannot create consent records against an unapproved or mismatched notice.
- Authenticated customers can submit and view privacy request cases for access, correction, erasure, consent withdrawal, grievance and nomination. Request creation and the initial event are transactional.
- Staff have a read-only privacy case queue and event-history view. It is protected by OIDC/MFA/RBAC using the dedicated `privacy.request.read` permission. The seed currently grants privacy read/manage permissions to `PLATFORM_ADMIN`; no broad support-agent grant is added. Staff assignment, verification and resolution actions are not yet exposed.
- The storefront now exposes a privacy request centre and the staff workspace links to the privacy case view.
- Existing support ticket workflows provide grievance intake, acknowledgement, response, status history and audit logging; staff actions use the existing support permissions and audit log.
- Added automated API tests for cookie receipt retrieval, hash-only visitor lookup, invalid preference payloads and unauthenticated customer/staff request access.

### Still not implemented or not verified

- No customer erasure/correction execution worker, processor propagation, legal-hold mechanism or approved data-category retention schedule is implemented by this change.
- No automatic deletion of customer accounts, orders, invoices, support messages or consent evidence is enabled. Existing idempotency and product-media cleanup jobs are separate operational retention controls, not a complete personal-data retention program.
- No privacy-case staff mutation/assignment/resolution API is exposed yet; the staff privacy view is intentionally read-only pending an approved case-handling procedure and tested lifecycle transitions.
- The cookie preference service does not itself load or gate any analytics/advertising scripts. Optional trackers must remain absent/disabled until a production tracker inventory and a tested tag/script consent gate exist.
- Outbound email/SMS/WhatsApp campaign systems are not connected to withdrawal propagation. The UI records customer choices but does not itself stop provider-side campaigns; campaign senders must check the latest consent state before delivery.
- No production cookie scan, vendor/processor audit, deletion dry run, backup expiry test, CERT-In tabletop, penetration test or legal/tax review was run here.
- Privacy/terms/grievance public pages still contain legal entity and contact placeholders. They must not be presented as approved policies.

### Safe operational rule

Do not delete customer data based on a generic timer. First classify each record, legal purpose, statutory recordkeeping requirement, active dispute/hold, downstream processor and backup lifecycle. Only execute a deletion rule after a named legal/business owner has approved the schedule and a staging dry run demonstrates correct scope.
