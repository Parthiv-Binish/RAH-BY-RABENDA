# Shipping tax treatment

Finance checkout policies now require a separate `shippingTaxMode`:
- `INCLUSIVE`: the courier amount supplied to checkout already includes GST.
- `EXCLUSIVE`: GST must be added to the courier amount using the configured shipping tax category.

The field is mandatory for every policy created through the finance API. The database prevents an active policy from having a null shipping tax mode. No default is selected for existing draft policies.
