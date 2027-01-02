# Site

The home page at trainwise.dev, where someone who hears of TrainWise sees how it gets them ready for race day and joins the waitlist for an invite.
Beside it are the season log, one real season told week by week, and articles that answer what endurance athletes search for.

It exists because the [docs website](../docs/README.md) explains the app to people already using it, and nothing explained TrainWise to someone deciding whether to try it, or let them ask for an invite.
It says only what the app does today, in the app's own words, and every number on it is an example and marked as one.

## Running it

From the repository root: `pnpm env:start backend site`, then `pnpm env:info --json` for the `site` service's address.
It runs through dev-env, so each checkout gets its own port; `pnpm env:stop` stops it.
A saved file shows in the browser without a restart.

The waitlist form reaches the local API, which `pnpm env:start backend` starts, and through it the fake Clerk and fake Turnstile check.
`pnpm env:start site` alone still serves the page, but joining then fails.
Locally the site never reaches a real Clerk, and the page's Turnstile widget uses Cloudflare's always-passing testing key.
To see the form's other answers, `POST {"status": 503, "times": 1}` to the fake Intervals.icu's `/_fake/clerk/waitlist/fail` and the next join fails, `POST {"times": 1}` to its `/_fake/turnstile/fail` and the next check fails, or start the site with `TURNSTILE_SITE_KEY=2x00000000000000000000AB` for the always-failing widget.

## Publishing an article or a week of the log

1. Add `content/articles/<address>.mdx`, or `content/season-log/<address>.mdx`, with the fields in `src/content/schema.ts` at its top and `status: draft`.
   Put its `screenshot`, a PNG of the app, beside it.
2. Read it in the browser: the local site shows drafts, and nothing else does.
3. Once the owner approves it, set `status: published` and its `date`, and open a pull request.
   The next deploy puts it on the site, in its section's RSS feed and in the sitemap.

The first week of the log also needs a `season.yaml` beside it, like the one in `test-content/season-log/`: the season's title, its phases and its races.
After a race, its `result` goes there, beside the last Forecast published before it.
Time off joins the phases only once it has passed, and the build stops on one that has not, so the log never says when the athlete will be away.
`test-content/` holds a made-up example of each file, which the tests read.
Until something is published, `/season-log` and `/articles` are not found, and no page links to them.

## Checking it

```bash
pnpm --filter site tests               # the waitlist route's answers: a good address, with and without the season log, a bad one, the API failing, a refused post, a browser without JavaScript
pnpm --filter site tests:integration   # the articles, the season log, their feeds and the sitemap, the home page's title, description, canonical address, Open Graph tags and share image, the answer page keeping the address and the season log box, and the pages the confirmation link and the email to connect again lead to, from its running dev server
pnpm --filter site build               # vinext's production build, into dist/, without the prerender Website.Vinext adds
```

## Deploying

The Deploy workflow builds it and deploys it as its own Worker on `trainwise.dev`, through `Website.Vinext` in [`backend/alchemy.run.ts`](../backend/alchemy.run.ts); [`backend/README.md`](../backend/README.md#deploying) has the rest.
Nothing deploys it from here.

## Where to start

| Path                   | What it holds                                                           |
| ---------------------- | ----------------------------------------------------------------------- |
| `src/app/page.tsx`     | The page, section by section                                            |
| `src/home/figures.tsx` | The figures, drawn in HTML and SVG from the app's colours               |
| `src/content/`         | The articles' and the season log's layout, their fields and their feeds |
| `content-plugin.ts`    | Reads `content/` at build, leaves out drafts and makes the share images |
| `src/waitlist/`        | The waitlist form, its Zod schema, Turnstile and the API's binding      |
| `src/app/waitlist/`    | The route the form posts to, and the answer page without JavaScript     |
| `worker/index.ts`      | The Worker entry Alchemy deploys, which hands every request to vinext   |

## What a newcomer cannot read from the files

- **It is built with vinext, not Next.js.**
  [vinext](https://github.com/cloudflare/vinext) is Cloudflare's reimplementation of the Next.js API on Vite, for Workers; the owner chose it over OpenNext, which adapts a real `next build` instead.
  The code is written against Next.js's App Router, and vinext provides every `next/*` import, so the `next` package is not installed and the types come from `vinext/types`.
  `vinext check` rates the site 95% compatible, the gap being App Router strict mode, which vinext does not turn on.
- **What vinext changed here.**
  `next/font/google` would load Inter from Google's servers under vinext, and gives no fallback metrics, so `@repo/brand/web.css` declares Inter's latin file from `@fontsource-variable/inter` itself, served with the page, and `layout.tsx` preloads it.
  Until it arrives the page shows Arial sized to Inter's metrics, so the swap moves nothing; the numbers come from the font files, and change only if Inter does.
  Images are imported with Vite's `?url` rather than as Next.js image objects, and Vite inlines the small favicon into the page.
  Vite allows one dev server per project, so the test's server passes `--bypass-lock` and keeps its own cache, beside a developer's.
- **Alchemy deploys it, not vinext's own tools.**
  `Website.Vinext` builds with Alchemy's own Cloudflare Vite plugin, so `vite.config.ts` registers only `vinext()`, and there is no `cloudflare.config.ts`, `@vinext/cloudflare` or Wrangler config.
  It also makes a KV namespace and turns on Workers Cache for vinext's data cache, which this page does not use.
- **It holds no secret.**
  The route hands the address to the API Worker's `Waitlist` entrypoint, through the service binding `WAITLIST` from `cloudflare:workers`, and the API checks Turnstile and calls Clerk with keys only it has.
  Deployed, Alchemy's Cloudflare plugin provides `cloudflare:workers`.
  In Node, under `vite dev` or `vinext start`, `vite.config.ts` points it at `local-bindings.ts`, which reaches the local API's entrypoint through the backend's Wrangler dev registry, the folder `dev.mjs` passes in `WRANGLER_REGISTRY_PATH`.
- **The home page is the same for everyone, so the edge keeps it.**
  vinext renders it at build (`prerender` in `vite.config.ts`), Website.Vinext seeds it into its cache, and it is sent with `s-maxage=300, stale-while-revalidate=3300`, from `revalidate` in `page.tsx` and `expireTime`: fresh for five minutes, and never more than an hour old after a deploy.
  Its stylesheet is inlined into the HTML, so nothing blocks its first paint.
- **Turnstile checks a person sent the form.**
  Cloudflare's script loads only when someone reaches for a form, so the page loads without it, and its managed widget stays out of sight unless Cloudflare needs the visitor to act.
  A failed check shows "Couldn't confirm you're a person" in a toast, and the next try gets a new token.
- **The form shows without JavaScript, but joining needs it.**
  Turnstile needs JavaScript, so a post without its token gets an answer that says to turn JavaScript on, with the address kept.
  It is a plain form posting to `/waitlist`; the route answers a browser with a redirect to `/waitlist/answer?result=<answer>`, a page rendered per request, never cached and not indexed, which shows the same answer with the address kept.
  The address goes there in a cookie that only that page receives, for a minute, so it never sits in an address bar or a log.
  With JavaScript, react-hook-form checks the address with the same Zod schema the route uses, in `zod/mini`'s smaller form, posts it asking for JSON, and shows the answer in place, or a toast when joining failed.
- **Joining twice looks the same as joining once.**
  The API calls Clerk's Backend API, `POST /v1/waitlist_entries`, with `notify: false`, since the form promises only the invite.
  Clerk returns the existing entry for an address it already has, so the form never reveals who is on the list.
- **The season log is a choice of its own, confirmed by email.**
  "Send me the season log" is a checkbox, unticked unless the visitor ticks it, since consent to email must be its own choice under the GDPR, and joining alone still sends nothing but the invite.
  A ticked box sends `seasonLog=on`, and the route hands the API `true`; the API asks Brevo to email its double opt-in link, as [`backend/README.md`](../backend/README.md#brevo) describes, so the form says a confirmation email is coming.
  The link lands on `/season-log/confirmed`, a page the same for everyone and not indexed, which says they're subscribed.
  Without JavaScript the answer page's address carries `seasonLog=on`, a choice that is no one's data, so the box comes back as it was sent.
  Locally the fake Brevo's `/_fake/brevo/confirmations` shows the confirmation emails it would have sent.
- **The route refuses what no form sends.**
  A post from another site's page, by its `Origin`, or larger than 4 KB is refused before it is read, and an address longer than 254 characters is not one.
  The answer page shows the address from its cookie only if it is one, since anyone can set the cookie.
- **Every response carries security headers.**
  The list is in `security-headers.json`: a Content Security Policy that allows only the site itself and Turnstile, HSTS, and no framing, sniffing or sensors.
  vinext's `headers()` sets them on pages and routes, and a zone rule in `backend/alchemy.run.ts` on the static files too.
- **The share image changes name when it changes.**
  Reddit and X keep the first image they saw at an address, so a new picture in `public/` gets a new file name, which `layout.tsx` names for Open Graph and X.
  It is a 1200 by 630 PNG of the hero's headline beside its example Week, in the light theme.
- **An article's share image is made at build, not in the Worker.**
  `share-image.ts` sets the title beside the page's screenshot, and Vite puts a hash of the image in its name.
  Drawing it on request would need more CPU time than Workers' free plan gives.
- **The colours are the app's.**
  `globals.css` imports `@repo/brand/web.css`, shared with the console, which imports `quiet.css`, maps its `light` and `dark` themes to the visitor's own setting, and names every token so Tailwind knows them.
  The form's field and button are `@repo/ui`'s, shadcn/ui on Radix shared with the console, sized for the page through `className`.
  The lockups and favicon are imported from `packages/brand/src/logo` at build time, not copied.
- **The zone's rules are in the deploy.**
  The rate limit on `/waitlist`, 10 requests in 10 seconds by IP, is in `backend/workers/api/src/edge.ts`, since Cloudflare's Free plan has one rate limiting rule for the whole zone.
