# CI validation status

CI is configured to run on pull requests and pushes to main and build/* implementation branches. The workflow starts PostgreSQL 17, applies all SQL migrations and reference seeds, then runs lint, typecheck, unit tests and builds the API/storefront.

The current implementation PR is awaiting the first run against the complete migration set. Do not merge or deploy until that run passes and any failures are fixed.
