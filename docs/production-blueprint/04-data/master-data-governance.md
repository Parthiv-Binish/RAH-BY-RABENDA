# Master Data Governance and No-Hardcoding Standard

## Policy
All mutable business data is stored in database tables and managed through authorised admin screens. Code contains technical invariants/reusable logic, not changeable business content or policy.

## Master groups
Departments/categories, brands, sizes/size systems, colours, fabrics, patterns, fits, seasons, tags, attributes, suppliers, warehouses, stores, countries/states/districts/cities/PIN codes/post offices, courier partners, serviceability, HSN/tax categories/rates, payment methods, order/payment/fulfilment/return statuses, cancellation/return reasons, channels, campaign/discount types, customer segments, support priorities, expense categories, notification templates, languages and units.

Use dedicated relational tables for important entities. Generic master groups/values only for simple enumerations. Include code, label, description, active, sort order, effective dates, metadata, translations and audit.

## Admin features
Create/edit/activate/deactivate/reorder; import/export; bulk update; duplicate detection; dry-run import; row-level errors; impact preview; history/version; scheduled effective dates. Prevent hard delete when referenced. Sensitive masters require approval.

## Geography
One PIN can map to multiple post offices. Store source and last-verified date. PIN validity and courier serviceability are separate. Lookup uses local dataset/cache with optional provider refresh and admin correction.

## Configuration
Runtime settings are versioned and environment-scoped. Secrets are references in a secret manager, never plaintext DB values. Sensitive changes require approval and audit.

## Acceptance tests
Add a category, size, colour, banner, campaign or template without code deployment. Update tax/shipping/serviceability through controlled workflow. Historical orders retain snapshots. Master imports report invalid rows and duplicates. Referenced masters cannot be physically deleted.
