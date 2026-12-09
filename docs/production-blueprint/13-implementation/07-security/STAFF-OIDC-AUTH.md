# Staff OIDC authentication and catalogue workspace

**Implementation baseline:** current `main` staff sign-in uses the `jose` library directly. Do not describe this flow as using `openid-client`.

## Sign-in and session flow

- Staff sign-in page: `/admin/login`; current workspace: `/admin/catalogue`.
- Next.js route handlers implement the confidential-client OIDC Authorization Code flow with PKCE S256.
- The login route discovers provider metadata from `/.well-known/openid-configuration`, creates cryptographically random state, nonce and PKCE verifier, and stores the transaction in an encrypted, short-lived JWE cookie.
- Callback handling checks state, exchanges the code with the PKCE verifier, verifies the ID token signature using the provider JWKS, validates issuer and audience, and checks the nonce and subject.
- Access and refresh tokens are stored only in the encrypted server-side session cookie. Browser JavaScript does not receive the access token and tokens are not written to localStorage.
- Session cookie: `rah_session`; transaction cookie: `rah_oidc_transaction`. Cookies are HttpOnly, SameSite=Lax, path=/, and Secure in production.
- JWE uses direct A256GCM encryption with a 256-bit key derived from `AUTH_SESSION_SECRET` using SHA-256.
- The Next.js server refreshes access tokens when near expiry. A refresh failure clears the local session.
- Same-origin validation protects state-changing storefront proxy routes. The browser calls same-origin Next.js API routes; those routes forward the access token server-to-server.
- Local sign-out clears application cookies. It does not end the user's global identity-provider session; RP-initiated logout is not implemented.

## Storefront environment

Configure in the storefront deployment's server-side environment, separately for preview/staging/production:

- `API_BASE_URL`: private API origin. Production must use HTTPS and must not rely on the development localhost fallback.
- `AUTH_OIDC_ISSUER`: exact OIDC issuer URL.
- `AUTH_OIDC_CLIENT_ID`: confidential client ID.
- `AUTH_OIDC_CLIENT_SECRET`: confidential client secret.
- `AUTH_OIDC_REDIRECT_URI`: exact registered callback, e.g. `https://shop.example.in/api/auth/callback`.
- `AUTH_SESSION_SECRET`: cryptographically random secret of at least 32 characters; keep it in protected server-side secret storage and consistent across instances of the same environment.
- `AUTH_OIDC_ACR_VALUES`: optional provider-specific assurance context for MFA.
- `AUTH_OIDC_RESOURCE`: optional resource indicator; coordinate with the provider's access-token audience configuration.
- `AUTH_OIDC_SCOPE`: defaults to `openid profile email offline_access`; provider must support refresh tokens if offline access is requested.

Never commit these values or expose them through `NEXT_PUBLIC_*` variables.

## API environment and claims

- `OIDC_ISSUER_URL`, `OIDC_JWKS_URL`, and `OIDC_AUDIENCE` must be configured together.
- API access-token verification independently validates issuer, audience, signature and expiry using the configured JWKS endpoint.
- Protected staff actions require an `amr` claim containing the exact value `mfa`.
- RBAC is checked on every protected API request against active staff identity, active role grants, scope and grant expiry.
- Provision staff identities and least-privilege roles in the database. Successful authentication alone does not grant access.
- Production API startup configuration now requires Neon database TLS, a shared Redis-compatible service, and complete API OIDC configuration.

## Security verification before launch

- Register the exact production callback URI with the selected identity provider.
- Verify provider issuer, signing algorithm, JWKS rotation, ID-token audience and nonce behavior.
- Verify access-token issuer, audience, subject, expiry, and MFA `amr` mapping against real provider-issued tokens.
- Verify refresh-token rotation and revocation behavior, key rotation, cookie flags, CSRF/origin checks, and logout behavior.
- Test disabled, suspended, unprovisioned and expired-grant staff identities.
- Test permission and scope enforcement at the API, not only by hiding UI controls.
- Complete independent security review and end-to-end IdP UAT.

## Current workspace scope and known gaps

The current storefront staff workspace provides product listing and draft product creation. The API also exposes catalogue operations for product updates, archive/publish, variant management, price approval, attributes, media upload lifecycle, and CSV import preview/commit. These API capabilities are not yet all surfaced in the staff UI.

Remaining UI/operations work includes:
- Product edit and variant management screens.
- Price approval queue with maker-checker visibility and audit history.
- Product publish/archive actions with permission-aware controls.
- Product media upload, ordering, alt-text and deletion workflow.
- Attribute definition and assignment UI.
- CSV import preview, error review and separate commit workflow.
- Staff operational dashboard and audit/event history.
- Provider-specific IdP configuration, staff provisioning and real MFA UAT.

No production identity provider, client registration, redirect domain, production secrets or staff provisioning should be assumed configured until verified by the operator. This document describes implemented application behavior and launch gates; it is not a claim that production authentication is operational.
