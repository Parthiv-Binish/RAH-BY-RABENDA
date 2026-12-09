# Persisted checkout shipping quotes

## API
`POST /api/v1/checkout/shipping/quote`

Requires customer authentication and a saved shipping address. The server:
- Resolves the customer and active cart from the verified identity.
- Selects one warehouse with an active pickup profile and sufficient stock for the complete cart.
- Uses variant weights and warehouse pickup PIN code.
- Reads the active Finance policy and current merchandise prices/tax categories.
- Computes declared shipment value server-side.
- Requests a courier quote using the provider-neutral adapter.
- Calculates shipping GST using the separately configured shipping tax mode/category.
- Persists the provider, service, PINs, weight, amount, tax split and expiry in a server-owned quote row.

The customer receives a quote ID and the server-calculated shipping/tax values. The order-placement operation must accept only the quote ID, verify customer/cart ownership and expiry, revalidate current cart and stock, then mark the quote USED in the same transaction as order creation.

## Current deployment behavior
The application currently registers no concrete courier provider. The endpoint therefore returns `COURIER_PROVIDER_NOT_CONFIGURED` and does not create a quote or pretend shipping is free. A carrier-specific adapter and credentials are still required.
