# Admin, CRM and POS Detailed Requirements

## Admin interaction patterns
Server-side tables, pagination, filters, saved views, bulk actions, CSV import/export, permission-aware controls and audit drawer. Avoid loading full datasets in browser.

## Product editor
Basics; category/collection; media; attributes; variants/SKU; price/tax; sourcing; stock visibility; SEO; publication/audit. Validate unique SKU and required variant attributes.

## Promotion editor
Campaign identity; date/time/timezone; audience; channels; eligible products/categories; discount effect; coupon; stacking/priority; budget/usage caps; margin floor; approval; banner association; preview/schedule. Include cart simulation and emergency pause.

## Visual Store Manager
Named slots/sections; desktop/mobile assets; copy/CTA; destination; audience; schedule/order; preview; approval; publish; rollback. Show cache invalidation and publication health.

## CRM customer 360
Verified identity/contact, addresses, consent history, tags/segments, orders, returns, lifetime spend, tickets, conversations, notes and owner. Mask sensitive fields by role. Consent changes require evidence.

## CRM inbox
Unified channel queue, customer/order context, assignment, SLA, internal notes, approved templates, attachments, human handoff, status and delivery/error states. Store provider IDs and webhook history.

## Campaign operations
Audience estimate; suppressed/opt-out count; template approval; schedule; quiet hours; frequency caps; test send; delivery/click/conversion reports; pause/cancel.

## POS
Store/terminal/cashier header; barcode/search; exact variant; cart; customer lookup; central discount/tax; tender; receipt; returns; cash open/close; expected vs counted cash and variance reason. Cashier cannot edit master prices or approve own high-value refund. First release online-only; offline mode needs separate design.

## Reporting
Every KPI defines formula, timezone, source tables, freshness, filters, permission and reconciliation source. Separate gross/net sales, tax, discounts, refunds, shipping and margin.
