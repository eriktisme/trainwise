# AGENTS.md

A router, not a manual. Find your task and follow the pointer.

## What this is

TrainWise, a personal multi-sport endurance training coach: an Expo app in `mobile/`, an API on Cloudflare Workers with Postgres on Neon in `backend/`, and shared configuration and the app-to-API contract in `packages/`.
Turborepo, pnpm, TypeScript, oxlint and oxfmt, Vitest, Maestro, Docker Compose, Alchemy.
What it is for, who it serves first and what it must never do are in [`PRODUCT.md`](PRODUCT.md): read it before deciding what a feature does.
The default branch is `master`.

## Commands

| Intent                                        | Command                           |
| --------------------------------------------- | --------------------------------- |
| Everything that must pass                     | `pnpm check`                      |
| Fix formatting                                | `pnpm format`                     |
| Integration tests your branch reaches, Docker | `pnpm tests:integration:affected` |
| Every integration test, Docker required       | `pnpm tests:integration`          |
| Start the backend                             | `pnpm env:start backend`          |
| Where this checkout's services are            | `pnpm env:info --json`            |
| Stop what this checkout started               | `pnpm env:stop`                   |
| Wipe the backend's local data                 | `pnpm env:reset backend`          |
| Run the app on the iOS simulator              | `pnpm --filter mobile ios`        |
| The app's Maestro flows, simulator running    | `pnpm --filter mobile e2e`        |

Use these rather than composing your own shell.

## Where to look

| Task                              | Read first                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------- |
| Deciding what to build            | `PRODUCT.md`, sections 16 to 18                                              |
| Changing the backend              | `backend/README.md` and `backend/AGENTS.md`                                  |
| Changing the app                  | `mobile/README.md` and `mobile/AGENTS.md`                                    |
| Deploying                         | `backend/README.md`, under Deploying                                         |
| Running services                  | `@evandam93/dev-env`'s [README](https://github.com/eriktisme/dev-env#readme) |
| Anything a person sees            | `.claude/skills/visual-craft/SKILL.md`                                       |
| A new screen or flow              | `.claude/skills/design-then-build/SKILL.md`                                  |
| Words a person reads              | `.claude/skills/writing-docs/SKILL.md`                                       |
| Naming a domain idea              | `GLOSSARY.md` and `.claude/skills/domain-modeling/SKILL.md`                  |
| The owner's goals, the build plan | `.private/` in the main checkout, below                                      |

## Done means

CI runs lint, type-check and the unit tests on what a pull request's changes reach, and on everything after a merge to `master`.
It starts no Docker and no simulator, so the integration tests and Maestro flows below are on you.
A pre-push hook, which `pnpm install` turns on, checks formatting, keys and lint in the files your branch changed, and type-checks what they reach.

1. Work in a worktree on a branch: `git worktree add .claude/worktrees/<name> -b <name> origin/master`, then `pnpm install`.
2. `pnpm check` exits 0.
3. `pnpm tests:integration:affected` exits 0 if you touched the backend's runtime or a package it runs on.
4. If you changed what a person sees in the app, run it on a simulator, run the Maestro flows it touches, and look at the screens in both themes.
5. If you added, removed or rewired a Worker, database or outside service, `backend/alchemy.run.ts` and `backend/README.md` show it.
6. Open a pull request whose description follows `.github/pull_request_template.md`. The owner merges it.
   Write it to a file and pass it with `gh pr create --body-file`, in plain paragraphs, since GitHub shows every line break.
   Its title follows the commit format, `type(scope): summary`, such as `feat(mobile): show today's workout`, because a squash merge makes the title the commit on `master`.

## Never do

- **Never invent a result.** Every number comes from a command that ran. Label reasoning as reasoning.
- **Never commit anything private.** No secrets, keys or people's details, in code, docs or commit messages. `pnpm secrets:check` catches the common keys, not all of them.
- **Never copy `.private/` into git, a worktree or a doc.** It holds the owner's personal goals and the build plan, and lives only in the main checkout, where `.git/info/exclude` keeps it out of git. From a worktree, read it at `$(git rev-parse --path-format=absolute --git-common-dir)/../.private`.
- **Never push to `master`.**
- **Never make a package depend on an app.** `pnpm check` enforces it, and fails on any workspace missing its `turbo.json` tag.
- **Never assume a port.** Ask `pnpm env:info --json`.
- **Never deploy without being asked.** Deploying costs money, and a person decides when it happens.
- **Never edit `mobile/ios` or `mobile/android`.** Expo generates them from `app.config.ts` and config plugins.

## How to change code

- **Code over documents.** The reason for a choice goes in a comment where it applies, the README of the area it shapes, or the pull request. There are no decision records.
- **Make the smallest change that does the job.** Modify before you create, and add no option or layer for a single caller.
- **Shared code comes last.** Code enters `packages/` once both the app and the backend need it, such as the API's types or the sync protocol. Until then, some duplication is the right answer.
- **Every package and app has a `README.md` and an `AGENTS.md`.** The README holds the contract and the reasons, and `AGENTS.md` lists only the rules that cost the most when missed. `pnpm check` fails without them.
- **A test earns its place by catching a mistake a person would notice.** Test through the public interface. Do not pin copy, repeat what the type checker proves, or assert on a mock you set up yourself.
- **A test is done only once you have seen it fail.** Break the behaviour it names, run only that test, watch it fail for that reason, then put the code back. Name that one-line change in the pull request.
- **Use the newest version of a dependency.** In the app, that means the newest one the current Expo SDK supports.
- **Format with `pnpm format`, which runs oxfmt.** Never run prettier.

## Writing docs

- **Write for a person reading it for the first time.** Open with what the thing does for the people using TrainWise and why it exists, then how it works.
- **Plain words first.** Name a term before you use it, or link to where it is explained.
- **Say it once.** Link to what already says it, rather than repeating it.
- **Keep it current.** A doc that describes code is updated in the same change as the code.
- **One sentence per line, and a plain hyphen, never an em dash.**

The voice and the shape of each kind of doc are in `.claude/skills/writing-docs/SKILL.md`.

## Handing work to an agent

- **One agent per branch.**
- **Commit each piece as it works**, so an agent that stops leaves nothing behind uncommitted.
