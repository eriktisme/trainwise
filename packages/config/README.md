# @repo/config

The TypeScript and Vitest configuration every workspace extends, and the checks that apply to all of them.

Keeping them in one package means a stricter compiler setting or a new test rule reaches every workspace at once.
Turborepo runs each check, with oxlint and oxfmt for lint and format, so one command covers every workspace and only does the work a change reaches.

## What you will find

- `tsconfig/base.json`: the strict base for all TypeScript.
- `tsconfig/react.json`: the base plus JSX and DOM types, for anything that renders.
- `vitest/unit`: the fast lane, which `pnpm tests` and CI run and which skips `*.integration.spec.ts`.
- `vitest/integration`: the Docker lane, which `pnpm tests:integration` runs, which fails at once when Docker is not running, and which never retries a failed test.
  Each file takes one of the machine's lane slots in dev-env's `lane-slot` setup file, before any of its hooks run, so waiting for another worktree's run never counts against the hook timeout.
- `src/workspace-rules.spec.ts`: rules no other tool enforces.
  Every workspace is tagged in its `turbo.json`, because `turbo boundaries` passes one that is not without a word, and every package has a `README.md` and an `AGENTS.md`.
- `src/check-secrets.ts`: fails CI's lint job and the pre-push hook when a file git would commit holds a Clerk, Sentry, Neon, Cloudflare or Anthropic key.
  It runs as `pnpm secrets:check`, outside turbo's cache, because it reads every file.
  Real keys belong in `.dev.vars` or `.env`, which git ignores.

## Using it

```json
{ "extends": "@repo/config/tsconfig/base.json" }
```

```ts
export { default } from '@repo/config/vitest/unit'
```
