# Docs

The public docs website, where an athlete learns what TrainWise does and how to use it, before and after they sign up.

It exists so that an athlete has one place to look, written in the words they know from other training apps, and so that the Coach and a support reply have a page to link to.
It covers only what "What works today" in the root [`README.md`](../README.md) says is built.
Developer docs stay in the READMEs.

The site is built with [Mintlify](https://www.mintlify.com/docs) and will be served at docs.trainwise.dev.
It is not published yet: it goes public with the app's public release, and which Mintlify plan it runs on is still open, so nothing here is hosted.

## Running it

From the repository root: `pnpm env:start docs`, then `pnpm env:info --json` for the `docs` service's address.
It runs through dev-env, so each checkout gets its own port and several worktrees can each run their own copy; `pnpm env:stop` stops it.
A page you save shows in the browser without a restart.
The first start on a machine downloads Mintlify's preview, which takes a few minutes.

## Checking it

```bash
pnpm --filter docs validate   # every page parses, every page in the navigation exists, and the site builds
pnpm --filter docs links      # no link points at a page that is not there
```

Neither is a Turbo task, and CI runs neither yet.

## Where to start

| Path                                           | What it holds                                                    |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| `docs.json`                                    | The site's name, colours and navigation                          |
| `getting-started/` to `reference/`             | One folder per group of the navigation, one `.mdx` file per page |
| `.mintignore`                                  | The files here that are not pages, so Mintlify never serves them |
| `.claude/skills/writing-athlete-docs/SKILL.md` | The voice and the shape of a page, at the repository root        |

## What a newcomer cannot read from the files

- **A page's path is its address.**
  The Coach and support replies will link to pages, so a path names the idea, such as `races/priorities`, and stays when the title changes.
- **A page with a title and nothing else is not written yet.**
  It holds its place in the navigation until its feature's page is written.
- **The colours are the Quiet accent** from `packages/brand/src/quiet.css`, copied into `docs.json` because Mintlify reads no CSS variables there.
- **Mintlify cannot be told to keep to one port.**
  When its port is taken it moves to the next, where dev-env would never look, so `preview.mjs` starts it and stops it if it moves.
  The same file makes it listen on 127.0.0.1, where dev-env checks that it is up.
