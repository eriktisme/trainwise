# Mobile

The TrainWise app, for iOS and Android.

It is an Expo app: React Native, with Expo Router turning each file in `src/app` into a screen, and Uniwind compiling Tailwind classes into native styles.
It runs as a development build rather than in Expo Go, because the native modules TrainWise needs, such as Apple Health, are not in Expo Go.

## What you will find

- `src/app`, the screens, one file per route, with `_layout.tsx` as the root that starts Sentry.
- `src/global.css`, every colour the app draws, as light and dark theme tokens.
- `maestro`, the end-to-end flows, which drive the built app on a simulator.
- `app.config.ts`, the app's name, identifiers and native configuration, from which Expo generates the `ios` and `android` projects.

## Running it

You need Xcode for iOS or Android Studio for Android.

```bash
pnpm --filter mobile ios       # builds a development build and opens it in the iOS simulator
pnpm --filter mobile android   # the same on an Android emulator
pnpm --filter mobile start     # only the bundler, for a development build already installed
```

To run the end-to-end flows, install [Maestro](https://maestro.dev), start the app on a simulator, then:

```bash
pnpm --filter mobile e2e
```

## Settings

The app reads these at build time, from the environment or `mobile/.env`, which git ignores:

| Variable                 | What it is                                                        |
| ------------------------ | ----------------------------------------------------------------- |
| `EXPO_PUBLIC_SENTRY_DSN` | Where crashes are reported; without it, nothing is sent           |
| `SENTRY_ORG`             | The Sentry organization an EAS build uploads source maps to       |
| `SENTRY_PROJECT`         | The Sentry project an EAS build uploads source maps to            |
| `SENTRY_AUTH_TOKEN`      | The token for that upload, kept as an EAS secret, never committed |

## Testing

- **Logic** is plain TypeScript with a Vitest spec beside it, `*.spec.ts`, which `pnpm check` runs.
- **Screens and journeys** are Maestro flows in `maestro`, run on a simulator.
