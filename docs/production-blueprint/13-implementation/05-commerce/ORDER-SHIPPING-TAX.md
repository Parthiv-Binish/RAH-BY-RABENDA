# Separate merchandise and shipping tax in order accounting

Orders now store:
- `tax_minor`: total GST across merchandise and shipping.
- `shipping_tax_minor`: the shipping portion of that total.
- `prices_tax_inclusive`: whether merchandise line prices already include GST.
- `shipping_tax_inclusive`: whether the courier amount already includes shipping GST.

The order grand-total check applies each inclusion mode independently:
- Merchandise GST is added only when merchandise prices are tax-exclusive.
- Shipping GST is added only when the courier amount is tax-exclusive.
- `tax_minor` must be at least `shipping_tax_minor`.

The transactional order service and integer totals calculator now preserve these separate treatments. Finance policy determines both modes; no default is assumed.
