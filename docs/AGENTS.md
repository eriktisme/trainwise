# Docs

`README.md` has what is here.
These are the rules that cost the most when missed.

- Read `.claude/skills/writing-athlete-docs/SKILL.md` before writing or changing a page.
  The reader is an athlete, not a developer, and the voice and the shape of a page differ from the READMEs'.
- A page says only what the app does today.
  Check each claim against the code and the feature's README, leave out what is behind a flag, and use the words the app's screens show, from `mobile/src`, since an athlete who reads a button's name here looks for that name on their phone.
- A change to what the athlete sees updates its page in the same pull request, or the page describes a screen that is gone.
- A change an athlete would notice on their phone adds an entry under Unreleased in `reference/whats-new.mdx`, written by hand in the athlete voice.
  It is not a generated changelog, so editing it is the point.
- A screenshot comes from a Maestro flow's `docs-` step, in both themes, into `images/`, never from a hand-made capture.
- Never rename or move a page's file without a redirect in `docs.json`.
  Its path is its address, and the Coach and support replies link to it.
- A new page joins the navigation in `docs.json`, and a file here that is not a page joins `.mintignore`.
  Mintlify serves every Markdown file it finds, so a README left out of `.mintignore` becomes a public page.
- Never edit a file in `logo/`.
  Change the logo in `packages/brand/src/logo` and run `pnpm --filter docs brand`.
- Set `lastUpdatedDate` in a page's frontmatter to today whenever you check the page against the app, whether or not it needed a change.
  The reader sees it as the page's date, and trusts the page by it.
- Run the site with `pnpm env:start docs` and read its address from `pnpm env:info --json`; never assume a port, since each checkout gets its own.
- Publish nothing.
  No `mint deploy`, `mint login` or custom domain: the site goes public with the app's release, and a person decides when.
