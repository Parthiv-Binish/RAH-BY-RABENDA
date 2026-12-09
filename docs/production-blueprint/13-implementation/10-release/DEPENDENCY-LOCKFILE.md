# Reproducible dependency installation

The monorepo uses pnpm 10.12.1 and Node.js 22. CI now prefers `pnpm install --frozen-lockfile` whenever `pnpm-lock.yaml` exists.

For the initial migration from a repository without a lockfile, the validation job installs with `--no-frozen-lockfile` and uploads the generated lockfile as a short-lived artifact. After a successful `main` validation run, a separate least-privilege job generates the canonical lockfile, commits it to `main` as `github-actions[bot]`, and pushes the commit. The bot push does not recursively trigger another workflow run.

All subsequent pull requests and pushes use the committed lockfile in frozen mode. Dependency updates must intentionally update `pnpm-lock.yaml` in the same pull request as package manifest changes. Do not delete the lockfile to bypass a frozen-install failure.

If repository branch protection prevents the bot commit, the job will fail and the generated lockfile artifact remains available for a maintainer to commit through a pull request. No third-party action or secret is required for this step; it uses the workflow's scoped GitHub contents permission.
