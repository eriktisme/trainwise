# Console

`README.md` has what is here.
These are the rules that cost the most when missed.

- Never give `console.trainwise.dev` a DNS record or a custom domain: the console exists only through the Gateway rule on the owner's enrolled device.
- The Worker answers nothing without a valid Access token, and the same `404` for a wrong token as for no page; keep `runWorkerFirst`, so no file is served before the check.
- Nothing the console shows about an Athlete is cached: every response stays `Cache-Control: no-store`.
- An Athlete is read only through `backend()`, and the operator it names comes from `operator()`, never from a form, a URL or anything else the browser sent.
- A look at an Athlete is a `POST` from a form with a `ReasonPicker`, never part of rendering a page, or a reload or prefetch writes an audit line nobody meant.
- A tab reads in its `open`, never while rendering, for the same reason.
- An email is sent only in the body of a POST, never in a URL, which logs and browser history keep.
- Health data is shown only by the Health data tab, and never kept past its countdown, in browser storage or in an address.
- Its logs carry no personal or health data, like the API's.
- vinext builds the console, so never add `next`, `@cloudflare/vite-plugin` or a Wrangler config; Alchemy's `Website.Vinext` deploys `worker/index.ts`.
- A button, field or badge comes from `@repo/ui`, shared with the site; add a new one there, as its README says, never into `console/`.
- Every colour is a Quiet token, from `@repo/brand/web.css` and `@repo/ui/theme.css`, which `src/app/globals.css` imports.
- Publish nothing: the Deploy workflow deploys the console, and a person starts it.
