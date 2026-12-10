# Privacy and Compliance — Release Approval Register

**Project:** RAH BY RABENDA  
**Assessment date:** 10 December 2026  
**Status:** Engineering readiness work in progress; legal publication and production compliance are not approved.

This register is a release-control artifact. It does not substitute for legal, tax, security, or business approval. A checkbox may be closed only when its named owner supplies dated evidence.

## 1. Decisions required from the business

| Decision / evidence | Required owner | Why it blocks publication |
|---|---|---|
| Full legal entity name, constitution, registered/principal address, CIN/LLPIN where relevant, and seller-of-record identity | Founder / Company Secretary / counsel | Policies and mandatory seller disclosures cannot contain placeholders or an assumed entity. |
| Business model for each sales channel: own-inventory seller, marketplace, reseller, social commerce, or mixed | Founder + Indian e-commerce counsel | Determines which E-Commerce Rules duties and intermediary questions apply. |
| Product categories, manufacturer/packer/importer status, country of origin and packaging declarations | Operations + Legal Metrology counsel | Product-specific Legal Metrology and sectoral disclosures cannot be inferred. |
| Customer geographies and whether minors may use the service | Product owner + counsel | Determines territorial, children's-data, age-assurance and consumer-law analysis. |
| Actual personal-data inventory, purposes, lawful basis, sources, recipients, processors and international transfers | Privacy lead + engineering | Privacy notice and consent copy must match deployed flows. |
| Complete vendor register and signed processor/data-processing terms | Procurement + legal + engineering | Hosting, email, analytics, support and payment providers must have reviewed roles, locations, safeguards, incident notice and deletion terms. |
| Category-specific retention schedule and legal holds | Legal + finance + operations | No blanket or arbitrary retention period is safe; tax, accounting, consumer and security records differ. |
| Grievance officer / customer-care lead name, designation, postal address, email, escalation route and coverage | Business owner + operations | Required customer-facing contact details are currently placeholders. |
| Privacy contact and CERT-In Point of Contact / incident owner / alternate | Business owner + security | Named operational accountability and contact publication must be real. |
| GST registration, state registrations, tax rates, HSN/SAC, invoice/credit-note format and accounting retention | Chartered Accountant / tax counsel | Tax claims and invoice calculations require professional validation. |
| Cookie and tracker inventory by environment, vendor, purpose, domain, lifespan, destination and consent gate | Engineering + privacy lead | Cannot claim optional trackers are blocked without a live scan. |
| 2026 E-Commerce Amendment applicability assessment and implementation plan before 1 January 2027 | Indian consumer-law counsel + operations | New requirements are scheduled to take effect 1 January 2027. |
| CERT-In scope, log-location design, six-hour incident escalation and any MSME relief applicability | Security lead + counsel | Hosting geography and business status are unknown; obligations must be assessed, not assumed. |

## 2. Required implementation evidence

- [ ] Public privacy notice with no placeholders; version, effective date and actual processing purposes.
- [ ] Terms and conditions reviewed against the actual seller model, product categories, pricing, payment, delivery, cancellation, returns, refunds, warranty and dispute terms.
- [ ] Cookie policy and preference UI with equally clear accept/reject controls; optional scripts blocked before consent; persistent settings link.
- [x] Purpose-specific customer consent records by purpose/channel, notice version, decision and capture metadata; withdrawal/deny decisions are recorded. Outbound vendor propagation remains outstanding.
- [ ] Withdrawal propagation to all relevant downstream systems and vendors, with a minimal lawful suppression/audit record.
- [ ] Privacy request intake for access/summary, correction, erasure where applicable, consent withdrawal and grievance; identity verification, assignment, due-date tracking, resolution and escalation.
- [ ] Retention/deletion jobs with legal holds, processor propagation, backup expiry policy and evidence of execution.
- [x] Existing support-ticket grievance workflow includes acknowledgement, staff responses, status history and audit events. Named grievance contact, statutory SLA configuration and NCH convergence evidence remain outstanding.
- [ ] Audit trail for privileged policy changes, consent changes, privacy requests, retention actions and grievance state changes; redact secrets and unnecessary PII.
- [ ] Server-side authorization and least-privilege access for staff workflows; no customer can read or mutate another subject's records.
- [ ] Security incident runbook, CERT-In reporting decision tree, first-noticed timestamp, designated contact, log preservation and vendor escalation.
- [ ] Data-flow and cookie scans in production-like environments, including reject and withdrawal paths.
- [x] Added automated tests for cookie receipt retrieval/hash-only visitor lookup, invalid preference payloads and unauthenticated customer/staff privacy request access. Purpose-isolation, downstream withdrawal, retention/legal-hold and full grievance lifecycle tests remain outstanding.

## 3. Legal and tax approvals — must remain open until evidenced

- [ ] Indian privacy counsel: DPDP Act and Rules commencement, notice, consent, rights, children's data, processors, cross-border transfers, retention, breach notices and any applicable legacy IT Rules.
- [ ] Indian consumer/e-commerce counsel: Consumer Protection Act, E-Commerce Rules and 2026 amendments, seller/marketplace role, grievance duties, dark-pattern audit/certificate and NCH convergence.
- [ ] Legal Metrology counsel: packaged-commodity declarations, online listing requirements, exemptions and product-category rules.
- [ ] Chartered Accountant / tax counsel: GST registration, place/time of supply, HSN/SAC, tax rates, invoice/credit note, returns and records.
- [ ] Security counsel / qualified security owner: CERT-In applicability, six-hour reporting, 180-day ICT logs in India, NTP and incident response.
- [ ] Brand/IP counsel: trademarks, product designs, photography, copy, licences, releases and marketing claims.
- [ ] Business owner: approve all named contacts, service levels, policy versions, retention schedule and customer-facing commitments.

## 4. Release decision

**Current decision: NOT APPROVED FOR PRODUCTION PUBLICATION.**

Reason: the repository's existing legal artifacts are explicitly drafts with placeholders; the business identity, business model, data flows, vendors, retention periods, cookie inventory, grievance contacts and professional approvals have not been evidenced in the inspected repository. The app implementation and automated privacy tests could not be verified from the repository file-search interface during this workstream, so this change does not claim that runtime controls have been implemented.

Do not publish draft legal text, display a dark-pattern compliance certificate, assert DPDP/CERT-In/GST/Legal Metrology compliance, or close this gate based only on this document.

## 5. Verification evidence expected before merge/release

- Link this register to approved legal opinions and signed business decisions (store restricted evidence outside the public repository).
- Attach automated CI results for the privacy/consent/requests/retention/grievance test suite.
- Attach a staging cookie/network scan and role-based access test report.
- Attach migration review and retention-job dry-run evidence from a disposable PostgreSQL environment.
- Record reviewer, approval date, document version and release commit SHA.


## 6. Engineering work completed on the privacy branch

The branch now extends the existing privacy foundation rather than replacing it:
- Cookie consent API can restore the latest preference receipt by hashed visitor identifier; storefront restore checks the current notice version.
- Authenticated customers have a privacy request centre for submitting and tracking requests.
- Staff have a read-only privacy case queue and event history, linked from the operations workspace.
- Existing support-ticket grievance workflow remains the write-enabled grievance mechanism.
- Added API tests for cookie receipts and privacy route authentication.

**Known engineering limitations:** staff privacy queue currently reuses the support-ticket read permission because dedicated privacy permissions have not yet been provisioned; staff privacy case resolution/assignment is not exposed; retention/deletion and downstream consent propagation are not implemented; optional trackers are not installed or gated by this component; public legal pages still contain placeholders. See `PRIVACY-SECURITY-IMPLEMENTATION.md` for the detailed gap register.

## 7. Release decision remains blocked

The user's instruction to proceed without waiting for approvals authorises engineering work; it does not supply missing business facts or professional sign-off. Keep production publication blocked until the open approvals in sections 1 and 3 have dated evidence and the remaining implementation checks in section 2 pass.
