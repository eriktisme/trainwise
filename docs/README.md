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
pnpm --filter docs lint    # every page parses, every page in the navigation exists, no link is broken, and the logo matches the brand package
pnpm --filter docs build   # the same checks on the pages, then Mintlify's strict build of the whole site
```

CI runs `lint` on a pull request that changes anything here, as one of its lint tasks.
The build stays local: it downloads Mintlify's preview, which is too slow for every pull request.
Both run with `MINTLIFY_TELEMETRY_DISABLED=1`, as the preview does, so Mintlify's CLI sends it no usage data from this repository.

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
- **The logo and favicon in `logo/` are copies** of the lockup, the mark beside the name, and of the favicon in `packages/brand/src/logo`, since Mintlify serves only files inside this folder.
  `pnpm --filter docs brand` copies them again after the mark changes, and `lint` fails while a copy is out of date.
- **The date on a page is the day it was last checked against the app**, from `lastUpdatedDate` in its frontmatter.
  Without that field Mintlify shows the day the file last changed in git, which a reformat moves and a check that found nothing wrong does not.
- **Mintlify cannot be told to keep to one port.**
  When its port is taken it moves to the next, where dev-env would never look, so `preview.mjs` starts it and stops it if it moves.
  The same file makes it listen on 127.0.0.1, where dev-env checks that it is up.
