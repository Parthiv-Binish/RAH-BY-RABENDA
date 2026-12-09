# Business Requirements Document

## Vision
Build a secure, scalable, India-first single-seller omnichannel commerce platform for RAH BY RABENDA. Take inspiration from strong fashion discovery and commerce usability without copying protected layouts/assets or introducing third-party sellers.

## Business model
Seller of record: RAH BY RABENDA. Sourcing: own/private-label production plus external suppliers/wholesalers. Departments: Men, Women, Kids and Lifestyle. Channels: website/PWA, future native apps, POS, staff-assisted Instagram/WhatsApp orders.

## Goals
1. Mobile-first product discovery and checkout.
2. One catalogue, price engine and stock ledger across channels.
3. Procurement, production batches, supplier costs and QC.
4. Unified POS and online customer/order history.
5. Admin-managed master data, promotions, banners and templates without code deployment.
6. CRM, support, consent-aware communication and segmentation.
7. Secure payment, shipping, returns, refunds and finance reconciliation.
8. Production-grade security, observability, backups and release discipline.

## Scope
In scope: storefront/PWA, account/address book, PIN lookup, catalogue, search/filter, cart, checkout, Razorpay, COD subject to policy, orders, returns/exchanges, POS, CRM, campaigns, promotions, CMS/banner manager, admin, master data, inventory, procurement, manufacturing records, shipping, notifications, finance, audit and analytics.

Not initial scope: marketplace seller onboarding/commissions, multi-brand marketplace, full ERP replacement, international tax/multi-currency, native apps before web operations are proven, AI recommendations before adequate data.

## Functional requirements
- Admin manages products, categories, attributes, variants, SKU/barcode and media.
- Search supports text, filters, sorting and pagination.
- Checkout revalidates price, discount, stock, address and serviceability server-side.
- Customers register/login, verify contact methods and manage multiple addresses.
- PIN lookup returns possible post offices/localities; delivery serviceability is separate.
- Orders preserve immutable item, price, tax and address snapshots.
- Payment creation/verification is server-side; signed webhooks are idempotent.
- Inventory uses reservations, atomic updates and movement ledger.
- POS supports cashier sessions, scan/search, permissioned discounts, tenders, receipts, returns and cash reconciliation.
- Campaigns support draft, approval, scheduling, activation, pause and expiry.
- Promotion rules are centrally evaluated across channels.
- CMS supports scheduled responsive banners, preview, publish and rollback.
- CRM stores profile, orders, enquiries, support, segments and consent.
- Supplier POs, goods receipts, invoices and payments are traceable.
- Manufacturing supports BOM/materials, production orders, batches and QC.
- Admin manages masters/configuration with audit and import validation.
- Reports cover sales, margin, orders, stock, returns, customers, channels and campaigns.

## Non-functional targets (proposed; validate)
Availability 99.9% monthly after operational maturity; WCAG 2.2 AA; Core Web Vitals green at p75; documented API latency budgets; RPO <=15 minutes and RTO <=4 hours only after restore design proves feasible. Use OWASP-aligned controls, privileged MFA, data minimisation and tested recovery.

## Business rules
No marketplace sellers. Product differs from sellable variant/SKU. Every variant has unique SKU. Available stock = on-hand - reserved - blocked. Discounts are server-calculated with explicit stacking, priority, eligibility and caps. Historical orders/invoices never change when master data changes. Payment, order, fulfilment and return statuses are independent. Marketing requires channel consent and compliant templates.
