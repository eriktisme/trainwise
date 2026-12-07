# @repo/contracts

`README.md` has what is here.
These are the rules that cost the most when missed.

- **A shape here is a promise to phones already installed.** A phone can run an older build for weeks, so add an optional field rather than rename or remove one.
- **Only shapes both sides need belong here.** A type only the backend or only the app uses stays where it is used.
- **Never import from `backend` or `mobile`.** A package never depends on an app, and `pnpm check` fails if one does.
