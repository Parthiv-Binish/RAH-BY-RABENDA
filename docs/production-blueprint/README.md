# RAH BY RABENDA — Production Blueprint

Version 1.0 | Planning baseline | 9 December 2026

This documentation pack defines the business, product, workflows, architecture, data, UI/UX, integrations, security, delivery and operations baseline for a production-oriented single-seller omnichannel commerce platform.

## Confirmed
- Single seller; no marketplace seller portal/commission model.
- Hybrid sourcing: own/private-label manufacturing and external supplier purchasing.
- Departments: Men, Women, Kids, Lifestyle.
- Website/PWA, future Android/iOS, POS, CRM, admin and assisted Instagram/WhatsApp orders.
- Central catalogue, pricing, campaigns, customers, orders and inventory.
- Admin-managed master data; no hardcoded mutable business data.
- India PIN lookup, multiple customer addresses and separate courier serviceability.
- OTP, password login/recovery and privileged staff security.
- Razorpay, OpenWA requested, Redis included.
- Vercel/Render/Supabase for build/staging; VPS-hosted PostgreSQL and Redis target for live production.

## Documents
- 01-business/BRD.md
- 01-business/stakeholders-raci.md
- 02-workflows/workflows.md
- 03-architecture/architecture-and-hosting.md
- 04-data/database-design.md
- 04-data/master-data-governance.md
- 05-product-design/ui-ux-and-navigation.md
- 05-product-design/page-by-page-spec.md
- 05-product-design/admin-crm-pos.md
- 06-integrations/integrations.md
- 07-security/security-architecture.md
- 08-delivery/phases-and-testing.md
- 09-operations/production-operations.md
- 10-assets/asset-inventory.md
- 11-decisions/open-decisions.md
- 12-api/api-and-events.md

## Non-negotiable standards
PostgreSQL is the system of record. Redis is not authoritative business storage. All mutable business data is database-backed and admin-managed. Money uses exact minor units/decimal. Inventory is ledger-backed and concurrency-safe. Payment, order, fulfilment and return states are separate. Server-side authorisation and RLS are mandatory. Secrets never enter Git/browser bundles/logs. Integrations use adapters. Production requires monitoring, backups, restore drills, rollback and named operational owners.

This is a design baseline, not a claim that software, infrastructure or legal compliance is already implemented. Confirm open decisions before production provisioning.
