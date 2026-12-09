# Tax-inclusive order totals

The order schema now records `prices_tax_inclusive` and applies the correct grand-total invariant:

- Tax-exclusive prices: `subtotal - discount + tax + shipping`.
- Tax-inclusive prices: `subtotal - discount + shipping`; tax is still recorded separately for invoice/reporting but is not added a second time.

Order items retain unit-price, discount, tax and line-total snapshots. The order creation service and total calculator now require the selected tax mode and use the same rule.

This change avoids double-charging GST for tax-inclusive catalogue prices. The finance policy still controls the mode; no default mode is selected.
