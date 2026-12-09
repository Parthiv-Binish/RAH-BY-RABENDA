# Database migration and seed operations

## Commands
Run from the repository root after setting DATABASE_URL and DATABASE_SSL in the local environment:

- `pnpm db:migrate` — applies sorted SQL migrations in individual transactions.
- `pnpm db:seed` — applies sorted SQL seeds in individual transactions.

## Safety behavior
- Every applied migration/seed stores a SHA-256 checksum in the private app_private schema.
- Re-running unchanged files is a no-op.
- Editing an already-applied file causes the runner to stop; create a new forward migration instead.
- A failed file is rolled back and recorded as unapplied.
- Production credentials are not part of CI; do not run these commands against production without a reviewed change window and backup.

## Required follow-up
- Add disposable PostgreSQL integration tests for clean install, rerun, checksum mismatch and rollback.
- Create a separate restricted migration role and runtime API role before production. Do not run the API as the database owner.
- Test backup/restore and migration rollback/forward-fix procedures before launch.
