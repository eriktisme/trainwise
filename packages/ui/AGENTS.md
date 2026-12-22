# AGENTS.md

- After `npx shadcn@latest add`, make the four changes in `README.md` before anything imports the component; the build passes without them, and the page quietly loses a colour or a corner.
- Never import with `@/` here: in an app it means that app's own `src/`, so the import breaks there and nowhere else.
- Every colour is a Quiet token or one of `theme.css`'s names for one; never a raw colour.
- Only the web pages, `site` and `console`, import this package; keep it free of React Native code.
