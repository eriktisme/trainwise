# Site

The home page at trainwise.dev, where someone who hears of TrainWise sees how it gets them ready for race day and joins the waitlist for an invite.

It exists because the [docs website](../docs/README.md) explains the app to people already using it, and nothing explained TrainWise to someone deciding whether to try it, or let them ask for an invite.
It says only what the app does today, in the app's own words, and every number on it is an example and marked as one.

## Running it

From the repository root: `pnpm env:start backend site`, then `pnpm env:info --json` for the `site` service's address.
It runs through dev-env, so each checkout gets its own port; `pnpm env:stop` stops it.
A saved file shows in the browser without a restart.

The waitlist form reaches the fake Clerk that the backend's fake Intervals.icu Worker serves, which `pnpm env:start backend` starts.
`pnpm env:start site` alone still serves the page, but the form then says it couldn't reach TrainWise.
Locally the site never reaches a real Clerk.
To see the form's failed answer, `POST {"status": 503, "times": 1}` to the fake's `/_fake/clerk/waitlist/fail`, and the next join fails.

## Checking it

```bash
pnpm --filter site tests               # the waitlist route's answers: a good address, a bad one, Clerk failing, a browser without JavaScript
pnpm --filter site tests:integration   # the page's title, description, canonical address and Open Graph tags, from its running dev server
pnpm --filter site build               # vinext's production build, into dist/, without the prerender Website.Vinext adds
```

## Deploying

The Deploy workflow builds it and deploys it as its own Worker on `trainwise.dev`, through `Website.Vinext` in [`backend/alchemy.run.ts`](../backend/alchemy.run.ts); [`backend/README.md`](../backend/README.md#deploying) has the rest.
Nothing deploys it from here.

## Where to start

| Path                   | What it holds                                                         |
| ---------------------- | --------------------------------------------------------------------- |
| `src/app/page.tsx`     | The page, section by section                                          |
| `src/home/figures.tsx` | The figures, drawn in HTML and SVG from the app's colours             |
| `src/waitlist/`        | The waitlist form, its Zod schema and the call to Clerk               |
| `src/app/waitlist/`    | The route the form posts to, and the answer page without JavaScript   |
| `worker/index.ts`      | The Worker entry Alchemy deploys, which hands every request to vinext |

## What a newcomer cannot read from the files

- **It is built with vinext, not Next.js.**
  [vinext](https://github.com/cloudflare/vinext) is Cloudflare's reimplementation of the Next.js API on Vite, for Workers; the owner chose it over OpenNext, which adapts a real `next build` instead.
  The code is written against Next.js's App Router, and vinext provides every `next/*` import, so the `next` package is not installed and the types come from `vinext/types`.
  `vinext check` rates the site 95% compatible, the gap being App Router strict mode, which vinext does not turn on.
- **What vinext changed here.**
  `next/font/google` would load Inter from Google's servers under vinext, and gives no fallback metrics, so `globals.css` declares Inter's latin file from `@fontsource-variable/inter` itself, served with the page, and `layout.tsx` preloads it.
  Until it arrives the page shows Arial sized to Inter's metrics, so the swap moves nothing; the numbers come from the font files, and change only if Inter does.
  Images are imported with Vite's `?url` rather than as Next.js image objects, and Vite inlines the small favicon into the page.
  Vite allows one dev server per project, so the test's server passes `--bypass-lock` and keeps its own cache, beside a developer's.
- **Alchemy deploys it, not vinext's own tools.**
  `Website.Vinext` builds with Alchemy's own Cloudflare Vite plugin, so `vite.config.ts` registers only `vinext()`, and there is no `cloudflare.config.ts`, `@vinext/cloudflare` or Wrangler config.
  It also makes a KV namespace and turns on Workers Cache for vinext's data cache, which this page does not use.
- **Locally it runs in Node; deployed, in the Worker.**
  The route reads `CLERK_API_URL` and `CLERK_SECRET_KEY` from `process.env`, which a Worker with `nodejs_compat` fills from its variables, and `dev.mjs` sets locally.
  The secret key is read only on the server, so it never reaches the browser.
- **The home page is the same for everyone, so the edge keeps it.**
  vinext renders it at build (`prerender` in `vite.config.ts`), Website.Vinext seeds it into its cache, and it is sent with `s-maxage=300, stale-while-revalidate=3300`, from `revalidate` in `page.tsx` and `expireTime`: fresh for five minutes, and never more than an hour old after a deploy.
  Its stylesheet is inlined into the HTML, so nothing blocks its first paint.
- **The form works without JavaScript.**
  It is a plain form posting to `/waitlist`; the route answers a browser with a redirect to `/waitlist/answer?result=<answer>`, a page rendered per request, never cached and not indexed, which shows the same answer with the address kept.
  The address goes there in a cookie that only that page receives, for a minute, so it never sits in an address bar or a log.
  With JavaScript, react-hook-form checks the address with the same Zod schema the route uses, in `zod/mini`'s smaller form, posts it asking for JSON, and shows the answer in place.
- **Joining twice looks the same as joining once.**
  The route calls Clerk's Backend API, `POST /v1/waitlist_entries`, with `notify: false`, since the form promises only the invite.
  Clerk returns the existing entry for an address it already has, so the form never reveals who is on the list.
  Clerk's answer is parsed with Zod, and anything unexpected shows as "Couldn't reach TrainWise".
- **The colours are the app's.**
  `globals.css` imports `packages/brand/src/quiet.css`, maps its `light` and `dark` themes to the visitor's own setting, and names the tokens the page uses so Tailwind knows them.
  The lockups and favicon are imported from `packages/brand/src/logo` at build time, not copied.
- **The zone's rules are in the deploy.**
  The rate limit on `/waitlist`, 10 requests in 10 seconds by IP, is in `backend/workers/api/src/edge.ts`, since Cloudflare's Free plan has one rate limiting rule for the whole zone.
