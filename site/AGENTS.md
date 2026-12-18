# Site

`README.md` has what is here.
These are the rules that cost the most when missed.

- The page says only what the app does today, in the words its screens use, from `mobile/src`.
  Nothing about price or the beta being free, and every number is marked as an example, since a visitor takes the page as a promise.
- Every colour is a Quiet token from `packages/brand/src/quiet.css`.
  A token the page has not used before gets its name in the `@theme reference` block in `src/app/globals.css`, or its class quietly does nothing.
- vinext builds the site, so never add `next`, `@cloudflare/vite-plugin` or a Wrangler config.
  Alchemy's `Website.Vinext` injects its own Cloudflare plugin and deploys `worker/index.ts`.
- Read `CLERK_SECRET_KEY` only in server code, and never give it a `VITE_` prefix, which Vite puts into the browser's bundle.
- The waitlist form stays a real `<form method="post" action="/waitlist">`, so it works without JavaScript; the route and the form check the address with the one schema in `src/waitlist/schema.ts`.
- Run the site with `pnpm env:start backend site` and read its address from `pnpm env:info --json`; never assume a port.
- Publish nothing: the Deploy workflow deploys the site, and a person starts it.
