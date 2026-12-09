# CI validation status

The PostgreSQL-backed CI workflow now disables package-manager cache until the repository lockfile is generated and committed. The workflow runs on pull requests and pushes to main/build branches, provisions PostgreSQL 17, applies migrations and seeds, then runs lint, typecheck, tests and builds.

A prior run stopped at setup-node because the lockfile was missing and package-manager cache was implicitly enabled. That workflow-only failure was corrected. The full validation run is still pending.
