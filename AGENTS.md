# AGENTS.md

A router, not a manual. Find your task and follow the pointer.

## What this is

TrainWise, a personal multi-sport endurance training coach: an Expo app in `mobile/`, an API on Cloudflare Workers with Postgres on Neon in `backend/`, the public docs website for athletes in `docs/`, the trainwise.dev home page with its waitlist in `site/`, the owner's support console in `console/`, and shared configuration and the app-to-API contract in `packages/`.
Turborepo, pnpm, TypeScript, oxlint and oxfmt, Vitest, Maestro, Docker Compose, Alchemy.
What it is for, who it serves first and what it must never do are in [`PRODUCT.md`](PRODUCT.md): read it before deciding what a feature does.
The default branch is `master`.

## Commands

| Intent                                        | Command                                |
| --------------------------------------------- | -------------------------------------- |
| Fix formatting                                | `pnpm format`                          |
| One package's unit tests                      | `pnpm --filter <package> tests`        |
| One unit spec                                 | `pnpm --filter <package> tests <path>` |
| Integration tests your branch reaches, Docker | `pnpm tests:integration:affected`      |
| Every integration test, Docker required       | `pnpm tests:integration`               |
| Start the backend                             | `pnpm env:start backend`               |
| Run the brand book                            | `pnpm env:start brand`                 |
| Run the docs website                          | `pnpm env:start docs`                  |
| Run the home page, with its fake Clerk        | `pnpm env:start backend site`          |
| Where this checkout's services are            | `pnpm env:info --json`                 |
| Stop what this checkout started               | `pnpm env:stop`                        |
| Wipe the backend's local data                 | `pnpm env:reset backend`               |
| Run the app on the iOS simulator              | `pnpm --filter mobile ios`             |
| The app's Maestro flows, simulator running    | `pnpm --filter mobile e2e`             |
| Score the Coach, against the fake Claude      | `pnpm --filter backend coach:eval`     |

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
| What would make the app better    | `.claude/skills/product-walk/SKILL.md`                                       |
| A feature or idea still vague     | `.claude/skills/grilling/SKILL.md`                                           |
| A new screen or flow              | `.claude/skills/design-then-build/SKILL.md`                                  |
| Building an issue                 | `.claude/skills/build-pr/SKILL.md`                                           |
| Reviewing a pull request          | `.claude/skills/review-pr/SKILL.md`                                          |
| Words a person reads              | `.claude/skills/writing-docs/SKILL.md`                                       |
| A page of the docs website        | `docs/AGENTS.md` and `.claude/skills/writing-athlete-docs/SKILL.md`          |
| A season log entry                | `.claude/skills/writing-season-log/SKILL.md`                                 |
| The trainwise.dev home page       | `site/README.md` and `site/AGENTS.md`                                        |
| Naming a domain idea              | `GLOSSARY.md` and `.claude/skills/domain-modeling/SKILL.md`                  |
| Filing an issue                   | `.github/ISSUE_TEMPLATE/`, then `gh issue create --label` with its labels    |
| The owner's goals, the build plan | `.private/` in the main checkout, below                                      |

## Done means

CI is the gate: a pull request merges only once every CI check is green.
The checks cover formatting, keys, boundaries, lint, type-check, the unit tests and the backend integration tests the change reaches, and on `master` all of them.
Don't run every check locally; CI does that.
It starts no simulator, so the Maestro flows below are on you.

Work on an issue starts with the `build-pr` skill, also when you hand it to another agent.

1. Work in a worktree on a branch: `git worktree add .claude/worktrees/<name> -b <name> origin/master`, then `pnpm install`.
2. While you work, run only the tests for what you are changing, through the package's own scripts, such as `pnpm --filter backend tests <path>` or `pnpm --filter backend tests:integration:affected`.
3. If you changed what a person sees in the app, run it on a simulator, run the Maestro flows it touches in light, and look at each changed screen once in dark too.
   If a page in `docs/` describes it, that page changes in the same pull request.
4. If you added, removed or rewired a Worker, database or outside service, `backend/alchemy.run.ts` and `backend/README.md` show it.
   The code says what a feature does, so an area's README changes only for a sentence that stops being true, a rule that spans files or a choice the owner made.
   What is not built yet is listed in `mobile/README.md`.
   The root `README.md` changes only when one of its own sentences stops being true, or for a whole new thing an athlete would choose TrainWise for.
   Its "Features" stays at about eight lines, so a new one replaces or joins another, and never says how a feature works.
5. Push. The pre-push hook, which `pnpm install` turns on, checks formatting, keys and lint in the files your branch changed, and type-checks what they reach.
6. Open a pull request, ready for review rather than a draft, so CI runs, with a description that follows `.github/pull_request_template.md`.
   Keep it under 250 words, in one-line bullets, so the owner can read it at a glance; write it to a file and pass it with `gh pr create --body-file`.
   Its title follows the commit format, `type(scope): summary`, such as `feat(mobile): show today's workout`, because a squash merge makes the title the commit on `master`.
7. Unless the change is Markdown alone, have an agent that did not write it review it with `.claude/skills/review-pr/SKILL.md`, and handle what it finds as `.claude/skills/build-pr/SKILL.md` says from "Have it reviewed" on.
8. Wait for every CI check to be green, with `gh pr checks --watch`, and fix what fails until it does. The owner merges it.
   When checks fail, let the whole run finish, fix every failure, and run those tests locally before you push again.
   Each push starts every check from a fresh install, so push once per round of fixes, never once per fix.

## Hard limits

- Never invent a result.
  Every number comes from a command that ran, and reasoning is labelled as reasoning.
- Never commit anything private: no secrets, keys or people's details, in code, docs or commit messages.
  `pnpm secrets:check` catches the common keys, not all of them.
- Never write in the repository, an issue or a pull request how a safeguard can fail or what a role could infer; tell the owner instead.
- Never copy `.private/` into git, a worktree or a doc.
  It holds the owner's personal goals and the build plan, and lives only in the main checkout, where `.git/info/exclude` keeps it out of git.
  From a worktree, read it at `$(git rev-parse --path-format=absolute --git-common-dir)/../.private`.
- Never push to `master`.
  It changes only through a pull request that CI has passed and the owner has merged.
- Never make a package depend on an app.
  CI's lint job enforces it with `pnpm boundaries`, and CI's unit tests fail on any workspace missing its `turbo.json` tag.
- Never assume a port.
  Each checkout gets its own free ports, so ask `pnpm env:info --json`.
- Never deploy without being asked.
  Deploying costs money, and a person decides when it happens.
- Never create or edit files in `mobile/ios` or `mobile/android`.
  Expo generates them from `app.config.ts` and config plugins, so an edit there is lost.

## How to change code

- Code over documents: names, types and tests say what the code does, and no README repeats them.
- A reason is written once, in the comment on the line it explains, which may run past one line only to give it.
  A reason that spans files is a rule in the area's README, naming the test that holds it.
- A choice the owner made is one line under "Owner choices" in the area's README: the choice, why, and the constant or test that holds it.
  Change one only when the owner asks, and ask for a missing reason rather than inventing it.
- A number athletes notice is a row in the table under "Limits" in the area's README, with the constant that holds it, and changes together with that constant.
- History stays in the commit, and a measurement carries its date and how to repeat it; there are no decision records.
- Make the smallest change that does the job.
  Modify before you create, and add no option or layer for a single caller.
- Shared code comes last.
  Code enters `packages/` once both the app and the backend need it, such as the API's types or the sync protocol; until then, some duplication is the right answer.
- Every package and app has a `README.md` and an `AGENTS.md`, and `AGENTS.md` lists only the rules that cost the most when missed.
  `packages/config`'s unit tests check that both exist, that a README's names do, and that no README over 2,000 words grows.
- A test earns its place by catching a mistake a person would notice.
  Test through the public interface, and do not pin copy, repeat what the type checker proves, or assert on a mock you set up yourself.
- Tests cost upkeep and CI time, so a change adds at most 300 net lines of test code.
  Past that, delete or merge tests that repeat another test or mirror the code, or say in the pull request why the new lines earn their place.
- A test is done only once you have seen it fail.
  Break the behaviour it names, run only that test, watch it fail for that reason, then put the code back.
  Name the most telling one-line change in the pull request, and the rest in the commit messages.
- Use the newest version of a dependency; in the app, the newest one the current Expo SDK supports.
- Format with `pnpm format`, which runs oxfmt, not prettier, because CI checks oxfmt's output.

## Writing docs

- Write for a person reading it for the first time: open with what the thing does for the people using TrainWise and why it exists, then how it works.
- Plain words first: name a term before you use it, or link to where it is explained.
- Say it once: link to what already says it, rather than repeating it.
- Keep it current: a sentence that a change makes untrue is corrected or deleted in that change.
- One sentence per line, and a plain hyphen, never an em dash.

The voice and the shape of each kind of doc are in `.claude/skills/writing-docs/SKILL.md`.

## Handing work to an agent

- One agent per branch, so no agent overwrites another's commits.
- Commit each piece as it works, so an agent that stops leaves nothing behind uncommitted.
