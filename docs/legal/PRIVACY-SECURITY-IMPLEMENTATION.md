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
