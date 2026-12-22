# AGENTS.md

- A new colour goes in `src/quiet.css`, in both themes, and a new pair the app puts on screen goes in `src/lib/token-pairs.ts`.
  The contrast spec only measures the pairs listed there, so an unlisted pair is never checked.
- Never record a contrast gap to make the spec pass without a reason a reader can check; fix the colour where you can.
- Change the mark in the SVGs under `src/logo`, then run `pnpm --filter mobile icons`, and rebuild the app for the icon to change.
- Stories read `src/quiet.css` through `src/book/tokens.ts`; never copy a value into a story.
- The app imports this package through `./quiet.css`, `./voice` and `./logo/*`, and the site and the console through `./web.css`; keep it free of React Native code so the book runs on the web.
- A new colour in `src/quiet.css` also gets its name in `src/web.css`'s `@theme reference` block, or the web pages cannot use it.
- Run the book with `pnpm env:start brand` and read its address from `pnpm env:info --json`; never assume a port, since each checkout gets its own.
