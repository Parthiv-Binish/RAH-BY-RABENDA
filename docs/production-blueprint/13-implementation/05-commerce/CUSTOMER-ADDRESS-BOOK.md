# Customer address book

## Implemented
- Authenticated customer address listing, creation and soft-deactivation.
- Every operation resolves the customer from the verified OIDC issuer + subject; callers cannot choose a customer ID.
- Address creation accepts a postal-code and post-office pair and resolves locality, city, district, state and country from active reference data.
- Address validation is restricted to active Indian postal records and matching post offices.
- Default shipping and billing flags are updated transactionally so an account has at most one active default of each kind.
- Customer address rows are retained as inactive instead of hard-deleted.

## API
- GET /api/v1/customer/addresses
- POST /api/v1/customer/addresses
- DELETE /api/v1/customer/addresses/:addressId

## Notes and remaining work
- Phone input uses international E.164-style validation; OTP ownership verification belongs to the identity/contact verification phase.
- Address edits, delivery serviceability, PIN-code data import quality, and checkout address snapshots remain separate work.
- This endpoint does not assert courier serviceability or promise delivery dates.
