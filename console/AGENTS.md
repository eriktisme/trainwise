# Console

`README.md` has what is here.
These are the rules that cost the most when missed.

- Never give `console.trainwise.dev` a DNS record or a custom domain: the console exists only through the Gateway rule on the owner's enrolled device.
- The Worker answers nothing without a valid Access token, and the same `404` for a wrong token as for no page; keep `runWorkerFirst`, so no file is served before the check.
- Nothing the console shows about an Athlete is cached: every response stays `Cache-Control: no-store`.
- Its logs carry no personal or health data, like the API's.
- vinext builds the console, so never add `next`, `@cloudflare/vite-plugin` or a Wrangler config; Alchemy's `Website.Vinext` deploys `worker/index.ts`.
- Components come from shadcn/ui on Radix, into `src/components/ui/`; after `shadcn add`, check its imports use `@/lib/utils` and its colours and radii are ones `globals.css` and Quiet define, as `README.md` says.
- Every colour is a Quiet token, which `src/app/globals.css` gets through `@repo/brand/web.css`, shared with the site; the console's own stylesheet adds only shadcn's names for them.
- Publish nothing: the Deploy workflow deploys the console, and a person starts it.
