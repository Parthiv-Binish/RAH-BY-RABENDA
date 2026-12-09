# Phase 5 — Storefront discovery

## Implemented
- Responsive home page with department navigation and brand-led editorial layout.
- Department/category collection listing page backed by the public catalogue API.
- Product detail page with brand, description, categories, variant options and current price display.
- Branded not-found state and responsive mobile layout.
- Server-side fetches with short revalidation; no browser database access.

## Not yet implemented
- Search suggestions, filters/facets, sort controls and infinite pagination UI.
- Real product images, image CDN and signed media delivery.
- Size guides, wishlist, customer account, cart, checkout, shipping and payment.
- Cookie/consent banner and privacy preference centre UI.
- Final brand assets and owner-approved visual design.

## Rules
- Storefront reads catalogue through the API only.
- Prices are displayed from integer INR minor units returned by the server.
- Add-to-bag remains disabled until cart, inventory reservation and checkout are implemented.
- No analytics or marketing trackers may run before consent controls are in place.
