# Mobile

`README.md` has what is here.
These are the rules that cost the most when missed.

- Expo changes every SDK release, so do not trust remembered APIs.
  Read the `expo` version in `package.json`, then the matching docs at `https://docs.expo.dev/versions/v<major>.0.0/`, or start from `https://docs.expo.dev/llms.txt`.
- Add a dependency with `pnpm exec expo install <package>`, which picks the version this SDK supports, then pin that exact version in `package.json`.
  Run `pnpm doctor` after.
- A library with native code needs a new development build, `pnpm ios` or `pnpm android`, before the app can use it.
- Routes live in `src/app` and nothing else does.
  Components, hooks and logic sit outside it, beside the feature they serve.
- Screens, components and the words on them use `GLOSSARY.md`'s terms.
  The app, the backend and the coach must call a thing by the same name, or a person sees a Workout in one place and a session in another.
- Build screens from `src/ui`, and write every word with its `Text`, which carries Inter; React Native's own `Text` falls back to the system font.
  A new piece joins the gallery, `src/app/gallery.tsx`.
- Every colour is a token from `packages/brand/src/quiet.css`, named through `className`, such as `bg-background`.
  Every theme defines the same variables.
- Never edit a migration in `src/db/migrations` once it has shipped; generate a new one.
  A phone that already ran it would never run the edit, and its tables would differ from everyone else's.
- The app works offline.
  A screen reads from the phone's own database, so today's workout and the plan open with no signal, and nothing a person enters, such as a check-in or an approval, waits on the network to save.
- A change reaches TrainWise only as a Command, saved with `saveChange`.
  Never write a table a Command changes any other way: screens show it rebuilt from the confirmed copy plus the outbox, so a direct write is lost at the next rebuild; `README.md`, under Sending changes, shows how.
- Lint refuses `useState`, effect hooks and lint-disable comments.
  Use the phone database or `use()` for data, `useActionState` for what a person does, `useSyncExternalStore` for outside sources, a ref callback for native views, and render for derived values, as `README.md` explains under State and effects.
- Switch a layout at the accessibility text sizes only inside `Stacking`, never with `stacks` by hand: it starts the part afresh when the size flips, or the part keeps its old layout's widths until the screen reopens.
- Logic a person would notice lives in plain TypeScript with a Vitest spec, and every journey has a Maestro flow.
  Vitest does not render components here.
