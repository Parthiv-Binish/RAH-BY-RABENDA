# Identity and access security decisions

- Authentication uses an external OIDC issuer; the API validates signed access tokens through a configured JWKS endpoint, issuer and audience.
- Only RS256 and ES256 signing algorithms are accepted by the initial verifier.
- The API uses the immutable token subject plus issuer to map an application identity. Email, display name and user-editable metadata are not authorization inputs.
- Authorization is database-backed RBAC with explicit global/store/warehouse scopes and optional grant expiry.
- A valid identity without a matching permission is denied. Missing auth configuration or DB connectivity fails closed.
- Staff MFA must be required by the chosen identity provider before privileged staff access is enabled.
- Customer/staff login, signup, recovery and MFA enrollment are not implemented in this repository yet. No password or OTP secret is stored by this API.
- The OIDC issuer, audience, MFA policy, token TTL, session revocation behavior and provider contract must be confirmed before exposing protected routes.
