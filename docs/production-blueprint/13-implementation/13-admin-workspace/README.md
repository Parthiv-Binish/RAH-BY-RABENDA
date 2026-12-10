# Admin workspace

**Status:** Core catalogue administration and authoring workflows implemented and merged. Remaining work is visual polish and authenticated UAT, not the missing APIs listed in the original phase draft.

## Delivered

- Protected same-origin admin API proxies with server-side staff session refresh, bearer-token forwarding, same-origin checks for mutations, strict path encoding and request-size limits.
- Staff sign-in/session/logout and protected catalogue workspace.
- Product create, edit, archive, publish/return-to-review and detail hydration.
- Category create/edit/archive with hierarchy validation and audited mutations.
- Variant and typed attribute authoring/assignment, including enum option validation.
- Effective-dated price changes with maker-checker approval and audit events.
- CSV import preview, row-level validation/errors, import history and separately authorized transactional commit.
- Signed media upload, content inspection, upload completion, metadata management and cleanup lifecycle.
- Server-side OIDC, MFA, RBAC, permission and audit enforcement; the UI is not an authorization boundary.

## Remaining code and verification

- Media image previews and richer media ordering/focal-point controls.
- A dedicated audit-history viewer and role-aware navigation refinements.
- Automated browser tests for staff workflows and negative authorization cases.
- Authenticated UAT with real test IdP tokens and provisioned scoped staff roles.
- Production object-storage/CDN configuration and real media/catalogue data.

## Safety

Price approval remains maker-checker controlled. Active products edited through protected workflows return to review where required. Production credentials, staff identities and real catalogue/tax decisions are not created by code or test fixtures.
