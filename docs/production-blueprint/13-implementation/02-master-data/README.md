# Phase 3 — Master data and governance

## Implemented
- Departments, country/state/district/city, postal code and post-office reference schema.
- Tax category and unit-of-measure master schema; rates are intentionally not seeded because GST classification/rates require accountant validation.
- Brand, hierarchical category, product attribute/value, reason-code, store and warehouse masters.
- RLS enabled and browser role table privileges revoked; server-side API is the access path.
- Updated-at triggers for mutable department, brand, category, store and warehouse records.
- Initial departments (Men, Women, Kids, Lifestyle), India country row, permission catalogue and least-privilege role templates.
- Public active-department read endpoint and authenticated, permission-guarded, audited department creation endpoint.
- Strict input validation, duplicate-code conflict response and transactional audit write.

## Rules
- Master rows are deactivated rather than deleted once referenced.
- Product SKU/barcode and financial transaction snapshots are immutable after issue.
- PIN/post-office data must retain source and verification timestamps; locality lookup is not courier serviceability.
- GST rates and HSN/SAC values require finance/accountant validation before production.
- Role assignments are not seeded to real users; an authorised platform administrator must provision access through audited tooling.

## Pending
- Import validated postal dataset and verify source licensing/freshness.
- Add audited CRUD APIs for remaining master types, import validation, duplicate detection, approval and export controls.
- Add seed/migration runner and integration tests against a disposable PostgreSQL instance.
