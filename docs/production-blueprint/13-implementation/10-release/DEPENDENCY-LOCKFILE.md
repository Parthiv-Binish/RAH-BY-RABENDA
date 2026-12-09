# Reproducible dependency installation

The canonical `pnpm-lock.yaml` is committed at the repository root. The workspace pins pnpm 10.12.1 and uses Node.js 22.

CI and all Render staging services install dependencies with `pnpm install --frozen-lockfile`. A dependency manifest change that does not include the corresponding lockfile update fails validation instead of silently resolving a different dependency graph.

## Dependency update procedure
1. Update the package manifest intentionally.
2. Run `pnpm install` locally using pnpm 10.12.1.
3. Commit both package manifest changes and `pnpm-lock.yaml` in the same pull request.
4. Confirm CI passes with frozen installation.
5. Review dependency changes and security advisories before merging.

Do not delete the lockfile or switch deployment commands to `--no-frozen-lockfile` to bypass an installation failure. If the lockfile is genuinely missing or corrupted, regenerate it in a dedicated maintenance branch, inspect the diff, and submit it through the normal pull-request and CI process.
