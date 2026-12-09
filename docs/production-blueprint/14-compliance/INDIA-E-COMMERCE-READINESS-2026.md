# India e-commerce and privacy compliance readiness

**Review date:** 10 December 2026  
**Scope:** Indian direct-to-consumer fashion/lifestyle e-commerce storefront, with a possible future marketplace/POS/WhatsApp sales channel.  
**Status:** Engineering readiness assessment, not a legal opinion. Applicability depends on the operating entity, seller model, turnover, product categories, hosting contracts and actual data flows. Obtain Indian counsel and tax/Legal Metrology review before launch.

## 1. Critical upcoming commencement dates

### Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025

The Act and Rules have phased commencement. Do not describe the entire DPDP framework as already operative on this review date.

| Effective date | Provisions | Project action |
|---|---|---|
| 13 Nov 2025 | Act sections 1(2), 2, 18–26, 35, 38–43, 44(1) and 44(3) | Track Data Protection Board, powers, definitions and institutional arrangements. |
| 13 Nov 2026 | Act section 6(9) and section 27(1)(d) | Confirm consent-manager-related provisions; RAH should not represent itself as a registered Consent Manager unless it applies and qualifies. |
| 13 May 2027 | Main processing/notice/consent/data-principal-rights/security/breach/accountability provisions listed in the commencement notification | Complete privacy notices, consent, rights workflows, breach procedures, retention and processor contracts before this date. |

The DPDP Rules, 2025 use a similar staged timetable:
- Rules 1, 2 and 17–21 commenced on publication (14 Nov 2025).
- Rule 4 commenced one year after publication (14 Nov 2026). This is the Consent Manager registration rule; it is not a requirement for every ordinary retailer to become a Consent Manager.
- Rules 3, 5–16, 22 and 23 commence eighteen months after publication (14 May 2027).

**Important:** The commencement dates above are calculated from the official notifications. Recheck the Act, Rules and corrigendum immediately before launch because the statutory framework may be amended.

### Consumer Protection (E-Commerce) (Amendment) Rules, 2026

The Gazette notification dated 9 Sep 2026 states that the amendments take effect on **1 Jan 2027**. Prepare and deploy before that date.

Requirements relevant to an ordinary e-commerce entity include:
- Prominently disclose the legal name, principal geographic address of headquarters and branches, website details, and customer-care/grievance contacts (email, landline and mobile).
- Grievance officer must acknowledge consumer complaints within 48 hours, provide the complainant a copy of the complaint as recorded, and redress within one month.
- Imported goods: disclose importer details and full country of origin.
- Participate in the National Consumer Helpline convergence process.
- Do not manipulate search results/indexes to mislead users.
- Clearly and prominently identify sponsored listings.
- When announcing a price reduction, show the prior price; the amendment defines prior price as the lowest price during the 30 days before the reduction announcement.
- Display the seller's name prominently on invoices in the same font size as the e-commerce entity's name.
- Comply with the Dark Patterns Guidelines, perform an annual self-audit and prominently display the certificate.

Additional obligations apply specifically to marketplace e-commerce entities and marketplace sellers, including seller disclosures, ranking-parameter transparency and restrictions on use of marketplace-collected information. These are conditional if RAH only sells its own inventory; re-assess before enabling third-party seller onboarding.

## 2. Other relevant Indian requirements

### Consumer Protection Act and Dark Patterns Guidelines, 2023
The Dark Patterns Guidelines apply to platforms systematically offering goods or services in India, advertisers and sellers. Review the storefront, checkout, promotions, account and cancellation flows for false urgency/scarcity, basket sneaking, confirm shaming, forced action, subscription traps, interface interference, bait-and-switch, drip pricing, disguised advertising, nagging and trick wording. No optional add-on, donation, shipping protection or marketing opt-in may be preselected.

### Legal Metrology (Packaged Commodities) Rules, 2011
Where products are packaged commodities and the rules apply, product pages and packaging must carry applicable declarations. These can include manufacturer/packer/importer name and address, country of origin for imports, generic commodity name, net quantity, manufacture/pack/import month and year, best-before/use-by where relevant, MRP inclusive of taxes, consumer-care details, unit sale price and dimensions where relevant. The Department's page lists amendments through 2026; validate current category-specific rules and exemptions with the Legal Metrology officer/counsel.

### GST
Tax invoice generation must be validated against CGST Act/Rules, including Rule 46 particulars and any applicable e-invoicing mandate based on the registered entity's turnover and transaction type. Confirm GSTIN, legal name/address, invoice serial numbering for each financial year, issue date, place of supply, HSN/SAC, taxable value, rate and tax breakup, recipient details where required, and IRN/QR requirements where e-invoicing applies. Do not infer e-invoicing applicability without the entity's turnover and registration details.

### CERT-In Directions under section 70B of the IT Act
The 28 Apr 2022 Directions require covered entities to:
- Report listed cyber incidents to CERT-In within six hours of noticing them or being informed.
- Maintain ICT-system logs securely for a rolling 180 days and within Indian jurisdiction.
- Synchronise ICT clocks with NIC/NPL or traceable NTP sources.
- Designate and keep current a Point of Contact for CERT-In.

The present Render staging Blueprint uses Singapore. Do not assume that this satisfies the Indian-jurisdiction log requirement. Before operating covered systems, select an India-resident log archive and confirm contractual/provider logs, access logs, retention, time sync and incident-response coverage. Hosting/data residency and log residency are separate questions.

### IT Act / legacy privacy requirements
Until the relevant DPDP provisions commence, counsel should confirm the continuing application of the IT Act and SPDI Rules, 2011 to the business and any sensitive personal data processed. Do not assume that the DPDP Act's enactment alone has already displaced every legacy requirement.

## 3. Project implementation mapping

| Area | Current engineering state | Remaining work / launch gate |
|---|---|---|
| Cookie consent | Consent banner with accept/reject/customise; receipt endpoint and consent-event persistence | Verify every tag/SDK is blocked before optional consent; add withdrawal/preference centre and consent-version evidence; test server-side tags and subdomains. |
| Privacy requests | Privacy request API and permission model exist | Implement verified identity checks, access/export/correction/erasure workflow, status notifications, statutory retention exceptions and response SLAs. |
| Privacy notice | Draft privacy page exists | Replace legal placeholders; map every purpose, data category, source, retention, processor, transfer and grievance contact; plain-language notice before collection. |
| Security | OIDC/MFA guards, RBAC, audit events, security headers and secrets validation | CERT-In India log archive, 180-day retention, NTP, incident PoC/runbook, tabletop exercise, backup/restore and independent security testing. |
| Customer support/grievance | Grievance page and support schema exist | Add legal entity and contact details, ticket tracking, 48-hour acknowledgement, complaint copy and one-month resolution workflow. |
| Product disclosures | Typed product/variant attributes and CSV import exist | Add conditional Legal Metrology declarations, country of origin/importer and required packaging data by product category. |
| Promotions/pricing | Effective-dated, approved price history exists | Use 30-day lowest prior price when announcing reductions; preserve announcement/effective timestamp and evidence; test price changes and variants. |
| Sponsored listings | No sponsored-placement product feature is currently documented | If introduced, add prominent sponsored labels and ad governance before launch. |
| Invoice | Invoice/credit-note schema exists | Generate GST-compliant invoice PDF/HTML; prominently show seller legal name in same font size as e-commerce entity; validate Rule 46 and IRN/QR when applicable. |
| Returns/refunds | Return and refund workflow foundations exist | Publish accurate policy; operationalise customer SLAs, pickup costs, refund timelines and evidence. |
| Dark patterns | No explicit design audit workflow exists | Perform annual self-audit; publish certificate; maintain review evidence for checkout, promotions, cancellation and consent. |
| NCH | Not integrated | Confirm participation/partner process and operating owner before 1 Jan 2027. |
| Marketplace | Third-party seller onboarding not established | If enabled, add seller identity, ranking transparency, marketplace data-use restrictions, seller contracts and fee controls. |

## 4. 30-day prior-price implementation

Catalogue API now returns `lowestPrior30DaysMinor` for the selected lowest-priced active variant and `lowestPrior30DaysMinor` per variant. It calculates the lowest approved price whose effective period overlapped the 30 days preceding the current price's `effective_from` timestamp, including a price that began before that window but remained in effect during it. Storefront collection cards and product variant rows show the 30-day prior price only when it exceeds the current price.

**Assumption to validate:** `effective_from` is being used as the date the reduction is first made available/announced to consumers. If merchandising announces a reduction earlier than the effective timestamp, or if an offer is communicated through another channel first, the data model must capture an explicit `announced_at` timestamp and calculate the prior price from that timestamp. The calculation must be tested for every SKU/variant and not substitute an MSRP/compare-at value for the statutory prior-price definition.

## 5. Required operating controls

1. Maintain a processing inventory and data-flow map: customer account, address, order, payment status, support, marketing, cookie/device identifiers, staff access, suppliers and couriers.
2. Maintain purpose-specific notices and separate optional marketing consent from order fulfilment and service messages.
3. Do not load analytics/advertising tags before consent where consent is required; provide withdrawal as easy as grant.
4. Keep payment-card data outside RAH systems; use provider-hosted checkout/tokenisation and do not log payment credentials.
5. Use processor agreements with hosting, email/SMS, courier, analytics and storage providers; assess subprocessors, access, security, breach notice and deletion.
6. Establish retention schedules by record type. Do not erase tax/accounting/order evidence that must be retained by law; document the lawful exception and restrict use.
7. Create a breach runbook with triage, containment, evidence preservation, CERT-In six-hour escalation where applicable, customer/regulator notifications under the law then in force, and a named 24x7 on-call owner.
8. Run annual dark-pattern self-audit and keep dated screenshots, test results, remediation and certificate.
9. Make grievance and customer-care details visible from the home page and checkout; create ticket IDs and timestamps for all complaints.
10. Review all customer-facing policies and checkout totals against actual operations before enabling live orders.

## 6. Business facts still required before legal publication

The implementation must not invent these values:
- Registered legal entity name, constitution, registered/principal office and branch addresses.
- GSTIN(s), PAN, state registrations, seller-of-record and place-of-supply policy.
- Customer-care email, landline/mobile, grievance officer name/designation and escalation contacts.
- Return/exchange windows, excluded categories, pickup and reverse-shipping costs, refund methods and service timelines.
- Whether products are own-brand/own-stock, imported, marketplace-sourced or sold by third-party sellers.
- Manufacturer/packer/importer details, country of origin, MRP and Legal Metrology declarations by SKU.
- Hosting, log archive and backup regions; data processors and cross-border transfer map.
- Marketing channels, analytics/ad pixels, cookie inventory and retention periods.

**Release rule:** Do not publish this document as a legal policy or claim statutory compliance based only on code completion. Obtain counsel/tax/Legal Metrology sign-off and complete the business facts and operational controls above.

## 7. Official sources

- DPDP Act commencement notification (13 Nov 2025): https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf
- DPDP Rules 2025 and enforcement timeline: https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa
- Consumer Protection (E-Commerce) Amendment Rules 2026, Gazette G.S.R. 789(E), effective 1 Jan 2027: https://consumeraffairs.gov.in/public/upload/files/E%20Commerce%20Amendment%20Rules%202026_1789128659.pdf
- Consumer Protection (E-Commerce) Rules and amendments: https://consumeraffairs.gov.in/pages/consumer-protection-acts
- Dark Patterns Guidelines 2023: https://consumeraffairs.gov.in/public/upload/files/The%20Guidelines%20for%20Prevention%20and%20Regulation%20of%20Dark%20Patterns%2C%202023_1732705993.pdf
- Legal Metrology (Packaged Commodities) Rules and amendments: https://consumeraffairs.gov.in/pages/legal-metrology-act/
- CERT-In Directions 28 Apr 2022: https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf
- GST e-invoice printing and Rule 46 fields: https://einvoice6.gst.gov.in/content/e-invoice-printing-process-mandatory-fields-modes-of-irn-generation/
