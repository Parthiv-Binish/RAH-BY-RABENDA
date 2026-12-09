# Staff OIDC authentication and catalogue workspace

## Sign-in flow
- Staff UI: `/admin/login`; catalogue workspace: `/admin/catalogue`.
- Login uses OpenID Connect Authorization Code Flow with PKCE S256, state and nonce.
- Provider callback: `/api/auth/callback`.
- The Next.js server exchanges the code, validates the ID token through `openid-client`, then stores access/refresh tokens in an encrypted JWE session cookie.
- Session cookies are HttpOnly, Secure in production, SameSite=Lax and scoped to the site. Tokens are not written to localStorage or returned to browser JavaScript.
- Same-origin Next.js proxy routes forward the access token to the API. The browser never receives the API bearer token.
- Access tokens are refreshed server-side when a refresh token is issued. Local sign-out clears the application session; it does not terminate the identity-provider's global session.

## Required Vercel environment
Set these in the storefront Vercel project for each environment:
- `API_BASE_URL` — private/reachable API origin used by server-side proxy routes.
- `AUTH_OIDC_ISSUER` — same issuer as API `OIDC_ISSUER_URL`.
- `AUTH_OIDC_CLIENT_ID` and `AUTH_OIDC_CLIENT_SECRET` — confidential OIDC client.
- `AUTH_OIDC_REDIRECT_URI` — exact callback URL, e.g. `https://storefront.example/api/auth/callback`.
- `AUTH_SESSION_SECRET` — at least 32 random characters; keep identical across storefront instances in the same environment.
- `AUTH_OIDC_ACR_VALUES` — optional provider-specific MFA assurance context.
- `AUTH_OIDC_RESOURCE` — optional OAuth resource indicator; configure it so the access token audience matches API `OIDC_AUDIENCE`.
- `AUTH_OIDC_SCOPE` — defaults to `openid profile email offline_access`; the provider must allow refresh tokens for `offline_access`.

## Required API environment and identity-provider claims
- API: `OIDC_ISSUER_URL`, `OIDC_JWKS_URL`, and `OIDC_AUDIENCE` must match the issuer, signing keys and access-token audience.
- Register the exact storefront callback URL with the identity provider.
- The provider must issue a signed JWT access token with `iss`, `sub`, the expected `aud`, and `amr` containing `mfa` after the staff member completes MFA.
- The ID token is validated during sign-in; the API independently verifies the access token and enforces MFA and role permissions on every protected request.
- Provision staff identities and role grants in the database. A valid login alone does not grant catalogue access.

## Security controls
- Authorization Code + PKCE, state, nonce and exact redirect URI.
- Encrypted JWE session cookie using AES-256-GCM direct encryption with a server-only key derived from `AUTH_SESSION_SECRET`.
- HttpOnly/Secure/SameSite cookie flags; no bearer token exposed to browser storage.
- Same-origin checks on state-changing proxy/logout routes.
- Admin routes are noindex and API calls remain protected by staff MFA and RBAC.
- Refresh-token failure clears the local session; provider errors are not reflected verbatim to the user.

## Launch limitations
- No identity provider, client registration, secrets, redirect domain or staff identities have been configured.
- Provider-specific MFA claim mapping and access-token audience/resource behavior must be verified with the selected IdP before UAT.
- The initial workspace supports product listing and draft product creation only. Product editing, price approval, media authoring, imports and operations dashboards need additional UI screens.
- Logout clears the local application session only; provider RP-initiated logout is not implemented.
- A real IdP end-to-end security test is a launch gate.
