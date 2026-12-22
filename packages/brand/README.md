# @repo/brand

What TrainWise looks and sounds like, in one place: the Intervals mark, the Quiet design system's tokens, and the voice the app writes in.

The app imports its colours, type and spacing from here, and a brand book shows them, so a value changed here changes in the app and in the book at once.

## What you will find

- `src/quiet.css`, the Quiet tokens: every colour in light and dark, the type scale, spacing and corners.
  It is the one file that holds real colours; `mobile/src/global.css` imports it as `@repo/brand/quiet.css`, and Uniwind compiles it for React Native.
- `src/web.css`, Quiet for the web pages, the site and the support console: the themes following the visitor's setting, every token named for Tailwind, Inter with a fallback sized to it, and the base styles both share.
- `src/logo`, the Intervals mark, four bars for easy, hard, easy, hard, as SVG files: the mark in light and dark, the lockup that sets TrainWise beside it in outlined Inter Bold, the app icons, Android's adaptive icon, the splash and the favicon.
  The app's `pnpm icons` renders its PNGs from them.
- `src/voice.ts`, how TrainWise writes, each rule with a line the app ships and a line it would not.
- `src/stories`, the brand book's pages, which parse `quiet.css` and import the SVGs rather than keep a copy of either.

## What is checked

- `src/lib/token-contrast.spec.ts` measures every text and mark colour the app puts on a surface, listed in `src/lib/token-pairs.ts`, against WCAG AA in both themes.
  A pair that misses is recorded there with its reason; the spec fails on a new miss and on a recorded one that now passes, so the list only shrinks.
  The same spec holds every colour in the logo files to a Quiet token.
- `mobile/src/ui/voice.spec.ts` checks that each Voice example is still a line the app ships.

## Running the brand book

From the repository root: `pnpm env:start brand`, then `pnpm env:info --json` for the `brandbook` service's address.
It runs through dev-env, so each checkout gets its own port and several worktrees can each run their own copy; `pnpm env:stop` stops it.
`pnpm --filter @repo/brand brandbook:build` writes a static copy to `storybook-static`.
Neither is a Turbo task, and nothing deploys the book: it is for reading locally.
