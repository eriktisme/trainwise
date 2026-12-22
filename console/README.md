# Console

The support console at `console.trainwise.dev`, where the owner answers an athlete's support question from one page instead of the production database.

It exists because support used to mean the owner's Neon account, which sees everything and logs nothing.
Today it is the shell every Stage 13 page fills: the top bar and its pages, each saying it is not built yet.

## Running it

From the repository root: `pnpm env:start console`, then `pnpm env:info --json` for the `console` service's address.
Locally vinext's dev server serves the pages alone, with no Worker and no Access in front, so it shows nothing private and needs no login.

## Checking it

```bash
pnpm --filter console tests   # the Worker's check of Access's token: a good one, none, another application's, another team's, a forged one, an expired one
pnpm --filter console build   # vinext's production build, into dist/
```

## Deploying

The Deploy workflow deploys it as its own Worker, through `Website.Vinext` in [`backend/alchemy.run.ts`](../backend/alchemy.run.ts), with the Zero Trust pieces below.
Step 8g of [`backend/first_deploy.md`](../backend/first_deploy.md) is the owner's part: the email, and enrolling the Mac.

## Only on the owner's device

Off the owner's enrolled Mac, the console does not exist: nothing answers that it is there.

1. **No DNS record.**
   The Worker takes a route on `console.trainwise.dev/*`, never a custom domain, which would publish a record.
   Anywhere else the name answers `NXDOMAIN`, like any name that does not exist, and the `*.trainwise.dev` wildcard certificate means no certificate log names it either.
2. **A Gateway DNS rule finds it for the owner.**
   On a device enrolled in the account's Zero Trust team, Gateway answers the name with the zone's own edge addresses for the owner's email only, and the route serves it there.
3. **Access in front.**
   The console's Access application lets in the owner's email, by a one-time PIN, on a device that passes the enrolled-device check: Gateway filters its traffic, which the consumer WARP app's does not.
   Someone who guesses the name and sends a request straight to Cloudflare sees Access's login, never the console.
4. **The Worker checks Access's token itself.**
   Every request needs a token the team signed for this application, or the Worker answers `404` with nothing in it, so a route Access does not cover still serves nothing.
   Every page it serves is `Cache-Control: no-store`.

The Zero Trust team, `eriktisme`, is the account's only one: TrainWise's deploy owns it, its one-time PIN login and its device enrolment application, which admits the owner's email.
It was Casefile's until 22 December 2026, when Casefile left the account.

## What a newcomer cannot read from the files

- **Next.js on vinext, like the site.**
  The pages are written against Next.js's App Router and built by [vinext](https://github.com/cloudflare/vinext), as [site/README.md](../site/README.md) explains; `worker/index.ts` wraps vinext's handler, so the Access check runs first.

- **Components are shadcn/ui on Radix.**
  They live in `src/components/ui/`, added with `npx shadcn@latest add <name>` from `console/`, and are ours to edit.
  `globals.css` names shadcn's colours after Quiet tokens, such as `primary` for `accent`; Quiet's `muted` is a text colour, so an added component's `bg-muted` becomes `bg-surface` and `text-muted-foreground` becomes `text-muted`.
  Quiet's radius scale stops at `3xl`, so a pill is `rounded-full`.
  shadcn's names are inlined, not CSS variables, so a component's raw `var(--secondary)` becomes the Quiet token's own, such as `var(--color-surface)`.
- **Owner only, with no roles.**
  The console is built for one operator; a second person, and a Support role, is a decision still to make.
- **The operator is not a Clerk user,** so the person reading athletes' accounts never sits among them.
- **It holds no secret and reads no Athlete yet.**
  Reading an Athlete goes through its own database role, in the next Stage 13 issue.
