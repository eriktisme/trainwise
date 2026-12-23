# Site

`README.md` has what is here.
These are the rules that cost the most when missed.

- The page says only what the app does today, in the words its screens use, from `mobile/src`.
  Nothing about price or the beta being free, and every number is marked as an example, since a visitor takes the page as a promise.
- Never set an article or a season log entry to `published` without the owner's approval of its text, and never commit a season log draft: it stays in `.private/`, as [`writing-season-log`](../.claude/skills/writing-season-log/SKILL.md) says.
- Every colour is a Quiet token from `packages/brand/src/quiet.css`.
  `src/app/globals.css` imports them through `@repo/brand/web.css`, shared with the console; a new token goes in `quiet.css` and gets its name in `web.css`'s `@theme reference` block, or its class quietly does nothing.
- A button or field comes from `@repo/ui`, shared with the console; add a new one there, as its README says.
- vinext builds the site, so never add `next`, `@cloudflare/vite-plugin` or a Wrangler config.
  Alchemy's `Website.Vinext` injects its own Cloudflare plugin and deploys `worker/index.ts`.
- The site's Worker holds no secret: a key belongs to the API, which the site reaches through its `WAITLIST` binding, and a `VITE_` prefix puts a value into the browser's bundle.
- A new outside origin the page loads from goes into the Content Security Policy in `security-headers.json`, or the browser blocks it.
- The waitlist form stays a real `<form method="post" action="/waitlist">`, so without JavaScript it still shows and answers; the route and the form check the address with the one schema in `src/waitlist/schema.ts`.
- Run the site with `pnpm env:start backend site` and read its address from `pnpm env:info --json`; never assume a port.
- Publish nothing: the Deploy workflow deploys the site, and a person starts it.
