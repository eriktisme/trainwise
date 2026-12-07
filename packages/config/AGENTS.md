# @repo/config

`README.md` has what is here.
These are the rules that cost the most when missed.

- A change here reaches every workspace, so CI runs every workspace's checks on it; wait for every CI check rather than trusting only this package's tests.
- Run `pnpm tests:integration` after changing `vitest/integration.ts` or `vitest/require-docker.ts`.
- Add a repository-wide rule to `src/workspace-rules.spec.ts` only when no existing tool can enforce it.
- List any new file such a rule reads under `tasks.tests.inputs` in `turbo.json`, or a cached run will pass without reading it.
