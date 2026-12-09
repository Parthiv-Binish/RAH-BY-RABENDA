# India Legal and Regulatory Compliance Matrix

**Review date:** 9 December 2026  
**Scope assumption:** RAH BY RABENDA is a consumer-facing brand/store website or app operating from India. Confirm whether it sells directly, operates a marketplace, hosts user content, or uses third-party social commerce. Applicability changes with the actual business model.

> This is an engineering planning aid, not a legal opinion. Indian counsel must confirm the business entity, product category, customer geography, platform role, sector-specific rules and the latest Gazette notifications before launch.

## 1. Core laws and practical obligations

| Instrument | When it applies / status | Product and operational requirements |
|---|---|---|
| Digital Personal Data Protection Act, 2023 (DPDP Act) and DPDP Rules, 2025 | India's digital personal data framework. Commencement is phased; see dates below. | Map personal data and purposes; clear notice; valid consent where relied on; data minimisation; processor governance; security safeguards; breach handling; retention/deletion; user rights and grievance workflow; children's data controls where applicable. Build now rather than waiting for every provision to commence. |
| Information Technology Act, 2000 and applicable rules | General IT/cyber law baseline, subject to amendments and interaction with DPDP commencement/repeal provisions. | Secure systems, respond to lawful orders, assess applicable legacy rules and offences. Counsel should confirm provisions/rules still applicable to this business and transition effects. |
| IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, as amended | Relevant if the service qualifies as an intermediary (e.g. hosts/transmits user information) or otherwise falls within a covered category. A normal brand storefront is not automatically an intermediary. | If applicable: publish rules/privacy policy/user agreement; prohibited-content policy; grievance officer and complaint mechanism; due diligence, response and preservation processes; evaluate current amendments including 2026 changes. |
| CERT-In Directions under IT Act s.70B, 28 April 2022 | Relevant to service providers, intermediaries, data centres, body corporates and government organisations within the direction's scope. | Incident response for Annexure I events within 6 hours of noticing/being informed; designate CERT-In point of contact; securely maintain ICT logs for rolling 180 days within Indian jurisdiction; time synchronisation to NIC/NPL or traceable NTP. Confirm scope and any applicable MSME extension/clarifications with counsel. |
| Consumer Protection Act, 2019 and Consumer Protection (E-Commerce) Rules, 2020, as amended | If the business is an e-commerce entity or marketplace participant. Direct inventory seller and marketplace models have different duties. | Accurate seller/business details, total price and charges, delivery/return/refund/warranty/payment information, grievance officer/contact, complaint acknowledgement/resolution workflow, no misleading ads/dark patterns, fair cancellation/refund practices. |
| Legal Metrology Act, 2009 and Packaged Commodities Rules, 2011 | If selling pre-packaged commodities and/or making online listings covered by packaged commodity declarations. | Verify mandatory declarations (manufacturer/packer/importer, generic name, net quantity, MRP inclusive of taxes, consumer-care details, country of origin where applicable) on package and online listing as required. Confirm product-specific exceptions. |
| GST laws and invoicing rules | If registered or required to register; depends on turnover, supplies, state/inter-state and business model. | Correct GST registration, tax calculation, tax invoice/credit note, returns, records and display of prices/taxes. Obtain CA review. |
| Payment and RBI requirements | Depends on payment flow. Use an authorised payment aggregator/gateway; do not handle/store sensitive card credentials unless appropriately certified and authorised. | Hosted/tokenised checkout; never store CVV, PIN, OTP or full card data; reconcile settlements/refunds; vendor due diligence; follow gateway and applicable RBI rules. |
| Copyright Act, 1957; Trade Marks Act, 1999; Designs Act, 2000 | Brand, product designs, photos, text, logos, user uploads and marketing assets. | Use licensed/original assets; document model releases and photographer/IP assignments; perform trademark checks; takedown and IP complaint workflow. |
| Telecom Commercial Communications Customer Preference Regulations (TRAI) and channel rules | If sending commercial SMS/voice communications; WhatsApp/email have separate platform and applicable legal requirements. | Use compliant sender/header/template/consent and preference systems as applicable; honour opt-outs; distinguish service messages from promotions. |
| Accessibility and other sector-specific requirements | Depends on customer segment, service and any government/regulated procurement or sector. | Conduct accessibility review (WCAG-informed); review any additional rules for products sold (e.g. cosmetics, food, electronics, textiles/labelling) before listing. |

## 2. DPDP phased commencement — important dates

The DPDP Rules, 2025 (G.S.R. 846(E), notified 13 November 2025) specify phased commencement:
- Rules 1, 2 and 17–21 commenced on publication (13 November 2025).
- Rule 4 (Consent Manager registration/obligations) commences one year after publication (13 November 2026).
- Rules 3, 5–16, 22 and 23 commence eighteen months after publication (13 May 2027).

The Act's commencement notification (G.S.R. 843(E), 13 November 2025) also phases commencement. Do not treat the entire Act or every Rule as already operative on the same date. Confirm the exact section-by-section commencement schedule from the Gazette before relying on a particular obligation or transition.

**Engineering decision:** Implement privacy notice, consent capture/withdrawal, processor controls, security, breach playbooks, rights workflows, retention and children's-data safeguards before the 13 May 2027 operational date, and review the 13 November 2026 Consent Manager milestone if the business intends to act as a Consent Manager (a normal store should not assume it is one).

## 3. IT Rules 2021 — role assessment

Complete a written role assessment:
- Does RAH BY RABENDA merely sell its own products through its own storefront?
- Does it host customer reviews, seller listings, community posts, user-uploaded images or other third-party information?
- Does it transmit/store third-party information on behalf of users?

If it is only a seller/storefront, do not automatically label it an intermediary. If it hosts/transmits user information, have counsel assess intermediary status and current amended Rules. If applicable, implement grievance and due diligence requirements, and keep the policy text aligned to the current MeitY consolidated Rules (including amendments published in 2025/2026).

## 4. CERT-In operational control

Create an incident response runbook with:
- Named security incident lead and alternate.
- Named CERT-In Point of Contact and maintained contact details.
- Detection/triage clock that records when the incident was first noticed or brought to the organisation's attention.
- A decision tree against CERT-In Annexure I; report covered incidents within six hours.
- Secure rolling 180-day ICT log retention within Indian jurisdiction, with access controls and tamper protection.
- NIC/NPL-traceable time synchronisation.
- Vendor contract clauses requiring immediate incident notification and preservation/cooperation.
- Evidence preservation and post-incident review.

Do not confuse the 180-day security-log rule with a blanket instruction to retain all customer personal data for 180 days. Personal-data retention must follow its own purpose/legal schedule.

## 5. E-commerce and customer transparency

If applicable, before checkout show:
- Legal business/seller name, geographic address and customer-care/grievance contact.
- Product description, size/variant, material/care details and country-of-origin declarations where required.
- Total price inclusive of applicable taxes and a clear breakup of mandatory charges.
- Payment methods, delivery estimates/charges, cancellation, returns, refunds and exchange conditions.
- Complaint ticket/reference and a clear escalation route.
- Authentic reviews and truthful endorsements; disclose paid/incentivised endorsements.
- No pre-ticked add-ons, hidden charges, false urgency, confirm-shaming or other dark patterns.

## 6. Compliance governance

| Control | Accountable owner | Evidence |
|---|---|---|
| Privacy notice, lawful basis and data map | Business owner + privacy/legal lead | Approved notice, data inventory, purpose register |
| Consent and cookie manager | Product + engineering | Consent logs, scan report, withdrawal test |
| Vendor/processor management | Engineering + procurement/legal | Vendor register, DPAs, security review |
| Security and CERT-In response | Security/engineering lead | Incident runbook, logs, NTP, PoC record |
| Consumer/e-commerce disclosures | Operations + legal | Checkout screenshots, policies, complaint register |
| Tax/invoice compliance | Finance/CA | GST registration and invoice tests |
| IP and marketing claims | Brand/marketing + legal | Asset licences, releases, claim substantiation |
| Periodic review | Business owner | Quarterly review and change log |

## 7. Official and primary references

- MeitY — [Digital Personal Data Protection Rules, 2025 and related notifications](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa)
- Gazette — [DPDP Rules, 2025, G.S.R. 846(E)](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)
- PIB — [Government notifies DPDP Rules](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014&lang=1&reg=3)
- MeitY — [IT Intermediary Rules 2021, updated 10 February 2026](https://www.meity.gov.in/documents/act-and-policies/information-technology-intermediary-guidelines-and-digital-media-ethics-code-rules-2021-it-rules-2021-IjM5QjMtQWa)
- CERT-In — [Directions under section 70B, 28 April 2022](https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf)
- Department of Consumer Affairs — [Consumer Protection (E-Commerce) Rules, 2020](https://consumeraffairs.nic.in/)
- India Code — [Central Acts and Rules](https://www.indiacode.nic.in/)

Re-check the official Gazette and regulator pages at each release; linked pages may be updated.
