# Storefront application

The customer-facing Next.js + TypeScript storefront is implemented. It is not an empty scaffold.

## Implemented routes and experiences

- Responsive branded home page and department navigation.
- Collection/category listings and product detail pages backed by the public catalogue API.
- Product search with empty, unavailable and no-results states.
- Product variants, price display, product media, wishlist and local bag/cart interactions.
- Customer address book and order history.
- Checkout UI connected to server-side address, shipping quote, preflight and idempotent order APIs.
- Customer cancellation and return requests, support centre and issued tax invoice viewer.
- Admin sign-in/session routes and protected catalogue, operations and privacy workspaces.
- Privacy, cookie preferences, terms, shipping/returns and grievance information pages.
- Loading, error and not-found states, metadata and responsive styles.

## Security boundaries

- Browser code never receives staff bearer tokens; same-origin server proxies forward them to the API.
- API-side OIDC, MFA, RBAC, ownership and scope checks remain authoritative.
- Cart contents in the browser are not trusted for price, tax, shipping or stock. Checkout recalculates server-side.
- Wishlist and pre-checkout bag persistence are device-local; authenticated cart/order state is server-backed where the relevant account flow is enabled.
- Razorpay remains disabled. Checkout/order creation safely blocks while a payment provider is not configured.

## Development

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --filter @rah/storefront dev
pnpm --filter @rah/storefront lint
pnpm --filter @rah/storefront typecheck
pnpm --filter @rah/storefront test
pnpm --filter @rah/storefront build
```

Set `API_BASE_URL` for server-side API calls and configure the matching public API origin only where required by the storefront proxy contract. Use HTTPS origins in production.

## Remaining verification and integration gates

Authenticated browser E2E/UAT with real test IdP identities, keyboard/screen-reader audit, cross-device browser checks, production API connectivity, approved catalogue/media data and final brand assets remain to be verified. A passing unit/CI build is not a substitute for those checks.
