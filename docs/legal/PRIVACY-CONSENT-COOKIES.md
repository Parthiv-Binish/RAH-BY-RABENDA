# Privacy, Consent and Cookie Requirements

**Project:** RAH BY RABENDA  
**Jurisdiction baseline:** India  
**Status:** Draft policy and product requirements — not approved for publication  
**Policy owner:** [Legal entity / business name]  
**Effective date:** [DD Month YYYY]  
**Contact:** [privacy email]  
**Grievance contact:** [name/title, postal address, email and response process]

> Do not publish this template unchanged. The business must confirm its legal name, address, contact details, actual data flows, vendors, retention periods, purposes and legal bases. Obtain review from qualified Indian privacy counsel.

## 1. Privacy notice — customer-facing draft

### Who we are
RAH BY RABENDA is operated by **[full legal entity name]**, having its registered/principal business address at **[full postal address, India]** ("we", "us", "our"). Privacy questions and requests can be sent to **[privacy email]**. Our grievance contact is **[name/title and contact details]**.

### Personal data we may process
Only enable collection that is genuinely required for the live service. Depending on the features used, this may include:
- Identity and contact details: name, email address, phone number and delivery/billing address.
- Order and transaction information: items, order history, payment status, refunds and invoices. Do not store full card numbers, CVV or UPI PIN.
- Account information: login identifier, authentication/security events and preferences.
- Customer support information: messages, complaints, returns and uploaded content.
- Device and usage information: IP address, browser/device attributes, security logs, pages/events and cookie identifiers, subject to the cookie controls below.
- Marketing preferences and consent/withdrawal records.
- Any additional category only after a documented necessity, purpose and lawful basis review.

### Purposes
We use relevant data to:
1. Create and administer accounts where requested.
2. Process orders, payments through authorised payment providers, delivery, returns and refunds.
3. Respond to support requests, complaints and statutory obligations.
4. Protect accounts, prevent fraud, investigate security incidents and maintain service reliability.
5. Send service/transaction messages.
6. Send promotional communications only where the required permission or other valid legal basis exists; provide a simple opt-out.
7. Measure site performance or personalise marketing only after the relevant optional cookie/consent choice.

We will not repurpose personal data in a way incompatible with the disclosed purpose without completing the required notice and lawful-basis steps.

### Sharing and processors
Data may be shared only as necessary with contracted hosting/cloud providers, payment gateways, logistics partners, customer-support providers, analytics/marketing providers (only as enabled and consented where required), professional advisers and lawful authorities. Maintain a vendor register, written processor terms, access controls, security review, deletion/return obligations and transfer assessment. Name material categories or providers in the production notice where appropriate.

### Retention
Retain personal data only for the documented purpose and applicable legal requirements. Publish a category-by-category schedule. Delete or irreversibly anonymise data when no longer needed, except where a legal hold or mandatory recordkeeping obligation applies. Do not use indefinite retention as a default. Keep security logs separately under the approved security schedule.

### Security
Use least-privilege access, encryption in transit and at rest where appropriate, secure secrets management, MFA for privileged access, backups, vulnerability/patch management, monitoring, staff confidentiality and tested incident response. No system can be represented as perfectly secure.

### Your choices and rights
Provide an accessible route to request access to a summary of personal data, correction/completion/updating, erasure where applicable, grievance redressal and nomination where provided by applicable law. Explain how to withdraw consent and the consequences for the service. Withdrawal must be as easy as giving consent; it does not invalidate processing already lawfully performed. Requests should be authenticated proportionately and handled within applicable statutory timelines.

### Children
Do not knowingly collect or process children's personal data without the age/parental-consent controls required by applicable law. Before enabling accounts or targeted features for children, obtain legal review of age thresholds, verifiable parental consent and prohibited tracking/targeted advertising rules. Do not simply rely on a checkbox for parental verification.

### Changes
Display the current version and effective date. Notify users of material changes in the manner required by applicable law. Do not silently expand purposes.

## 2. Consent UX requirements

- Give a standalone, clear notice before or at the point of collection. State the data categories, each specific purpose, the service being enabled and the means to withdraw consent/exercise rights/complain.
- Separate essential service processing from optional marketing, analytics and personalisation choices.
- Use unticked controls for optional consent. No bundled, forced, deceptive or dark-pattern consent.
- Do not make optional marketing consent a condition of purchasing or accessing an unrelated core service.
- Record consent evidence: pseudonymous user/session reference, notice version, purposes/categories, affirmative action, timestamp, source/channel and withdrawal timestamp. Avoid storing unnecessary raw personal data in the consent log.
- Provide an equally accessible withdrawal mechanism in account settings and/or a persistent privacy-preferences link.
- On withdrawal, stop the affected processing and propagate the change to relevant processors/systems promptly; retain only a minimal suppression/audit record where lawful.
- Provide granular purpose-level choices and a clear "Reject optional" action as prominent as "Accept all".
- Keep a consent-management audit trail; restrict access and define retention.
- For email/SMS/WhatsApp promotional campaigns, maintain channel-specific opt-in/opt-out and comply with applicable telecom/platform requirements. Transactional messages must not be disguised as marketing.

## 3. Cookie notice and controls

### Cookie categories
| Category | Examples | Default |
|---|---|---|
| Strictly necessary | Session, cart integrity, login security, load balancing, consent preference | On where genuinely necessary |
| Preferences | Saved language or non-essential personalisation | Off until choice, unless demonstrably necessary |
| Analytics | Traffic measurement, performance analytics, heatmaps | Off until consent where required |
| Advertising/targeting | Ad pixels, cross-site tracking, retargeting | Off until consent where required |

The exact classification must be based on the actual cookie/script inventory, not vendor marketing descriptions.

### Required behaviour
1. On first visit, show a concise cookie banner with **Accept optional**, **Reject optional**, and **Manage preferences** choices.
2. Do not load non-essential cookies, pixels, SDKs, analytics tags or third-party tracking before the relevant choice.
3. Make necessary-only operation possible without accepting optional cookies.
4. The preferences panel must list purposes and relevant vendors in plain language.
5. Store the preference and notice version; respect it on subsequent pages and visits.
6. Provide a persistent footer link labelled "Cookie settings" so the visitor can change or withdraw a choice.
7. When consent is withdrawn, stop future collection and clear accessible non-essential cookies/local storage where technically possible; notify vendors/processors as applicable.
8. Avoid pre-selected optional toggles, misleading colours, repeated prompts, cookie walls for optional tracking, and making rejection harder than acceptance.
9. Set secure cookie attributes: Secure, HttpOnly where not client-readable, SameSite appropriate to the flow, narrow Path/Domain, sensible expiry. Never put secrets or payment credentials in cookies.
10. Maintain a cookie register: name, provider, purpose, category, first/third party, domain, lifespan, data collected, destination, transfer location and consent condition. Re-scan after every analytics/marketing/vendor change.

### Suggested banner copy
"We use necessary cookies to keep the store working. With your permission, we also use optional analytics and advertising cookies to understand usage and improve promotions. You can accept all optional cookies, reject them, or choose by purpose. You can change your choice at any time in Cookie settings."

Buttons: **Accept optional** · **Reject optional** · **Manage preferences**

## 4. Website legal pages and footer
Publish and keep linked from every page:
- Privacy Policy
- Cookie Policy / Cookie Settings
- Terms and Conditions
- Shipping and Delivery Policy
- Returns, Refunds and Cancellation Policy
- Contact Us
- Grievance Redressal / Customer Support
- Product pricing, taxes, payment and seller/business identity disclosures as applicable

## 5. Release gates
No production launch until the actual data map, cookie scan, privacy notice, cookie controls, processor contracts, retention schedule, grievance workflow, security incident plan and legal review are complete. See the compliance matrix and implementation checklist.
