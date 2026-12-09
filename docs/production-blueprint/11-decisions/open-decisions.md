# Open Decisions and Architecture Decision Records

## Confirmed
Single seller; hybrid own/external sourcing; Men/Women/Kids/Lifestyle; POS/CRM/campaigns/banners; admin-managed master data; PIN lookup/multiple addresses; OTP/password recovery/security; Razorpay/OpenWA/Redis; Vercel/Render/Supabase build/staging; VPS PostgreSQL/Redis production target.

## Proposed defaults needing owner approval
Modular monolith; TypeScript/Next.js; Node API; one warehouse/store initially with multi-location schema; web/PWA before native app; POS online-only first; India/INR and English initially; guest + account checkout; prepaid/COD only after policy; official WhatsApp platform for production-critical messaging; PostgreSQL source of truth; Redis non-authoritative cache/queue.

## Open decisions
1. Exact logo, colours, fonts and tone.
2. Warehouse/store count at launch.
3. Own/third-party fulfilment.
4. Courier provider, rates and serviceability.
5. COD fee, verification and RTO policy.
6. Return/exchange window, exclusions, pickup and refund timeline.
7. GST registration, HSN, invoice/credit-note and accountant review.
8. OTP/SMS/email providers and India DLT route.
9. WhatsApp BSP/official platform, OpenWA permitted use, number ownership and templates.
10. Production identity if leaving Supabase managed auth.
11. Production object storage/CDN.
12. VPS vendor/region/sizing and named DBA/SRE.
13. Redis queue durability/technology.
14. Traffic, catalogue, order and POS concurrency estimates.
15. Budget, team, launch date, support hours/on-call.
16. Languages/accessibility/international scope.
17. Accounting integration.
18. Privacy, consent, retention and legal review.

## ADR template
ID/title; status; context; options; decision/rationale; consequences; security/privacy; migration/rollback; owner/date.

ADR-001 Modular monolith — proposed; split only when scale/team ownership justifies.
ADR-002 PostgreSQL source of truth — proposed; Redis is rebuildable except explicitly durable queue use.
ADR-003 OpenWA isolation — proposed; never critical to checkout/payment/account security; official WhatsApp integration preferred.
