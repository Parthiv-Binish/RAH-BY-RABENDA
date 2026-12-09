# Page-by-Page Specification

## Customer pages
| Page | Required content | Main behaviour |
|---|---|---|
| Home | Scheduled hero, departments, collections, new/trending, trust strips | CMS-driven sections and campaign banners |
| Department landing | Editorial image, subcategories, collections | Browse |
| PLP/category | Product grid, filters, sort, count | Filter by size/colour/price/material/stock |
| Search | Query, suggestions, recent searches, results | Typo tolerance and no-result guidance |
| PDP | Gallery, title, price, variants, size guide, stock, PIN check, description, care, reviews | Variant, wishlist, cart |
| Size guide | Category/fit measurements | Admin-managed content |
| Wishlist | Saved products, price/stock state | Move/remove |
| Cart | Lines, quantity, coupon, totals | Revalidate stock and price |
| Checkout | Contact, address, PIN, serviceability, shipping, payment, summary | Guest/account, Razorpay/COD policy |
| Confirmation | Order ref, payment status and next steps | View order |
| Login/register | Mobile/email/password/OTP | Verification |
| Forgot/reset | Recovery request and secure completion | Generic response |
| Account | Profile, addresses, orders, preferences | Manage |
| Address book | Multiple labelled addresses/defaults | PIN lookup |
| Orders | List/detail/timeline/invoice/tracking | Eligible cancel/return |
| Return/exchange | Policy, eligible items, reason/evidence | Request and track |
| Reviews | Verified purchase review | Moderation |
| Help/contact | FAQ, ticket, WhatsApp | Human handoff |
| Legal pages | Terms, privacy, shipping, returns | Versioned content |

## Admin pages
Dashboard: KPIs, date range, sales trends, exceptions, low stock, campaign/payment alerts.
Product list/editor: filters, bulk actions, identity, category, media, attributes, variants, SKU/barcode, source, tax, price, SEO and publish.
Category/attribute manager: hierarchy, values, filterability and variant rules.
Inventory: on-hand/reserved/blocked, ledger, adjustments and approvals.
Procurement: suppliers, PO, receipt, QC, invoice match and payments.
Orders: queue, payment, fulfilment, timeline and exception actions.
Campaign manager: audience, targets, discount, stacking, limits, schedule, approval, preview, pause.
Banner/CMS editor: slots, responsive assets, copy, CTA, destination, schedule, preview, publish and rollback.
CRM: customer 360, consent, segments, orders, conversations, tickets and notes.
Master data: CRUD/import/history/reference protection.
Finance: invoices, refunds, settlement, COD/POS reconciliation.
Staff/security: permission matrix, scope, MFA, sessions and audit.
Integrations: provider health, webhook logs, template status and retry; never show secrets.

## POS screens
Cashier login; store/terminal selection; shift open; billing/scan; customer lookup; tender/payment; receipt; return/exchange; shift close and variance.

Protect admin/POS routes server-side. Preserve validated deep links after login.
