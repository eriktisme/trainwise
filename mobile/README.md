# Mobile

The TrainWise app, for iOS and Android.

It is an Expo app: React Native, with Expo Router turning each file in `src/app` into a screen, and Uniwind compiling Tailwind classes into native styles.
It runs as a development build rather than in Expo Go, because the native modules TrainWise needs, such as Apple Health, are not in Expo Go.

## What you will find

- `src/app`, the screens, one file per route, with `_layout.tsx` as the root that starts Sentry and Clerk.
- `src/api`, how the app calls the API as the signed-in person.
- `src/global.css`, the Quiet design system: every colour the app draws, as light and dark theme tokens, and the type, spacing and corner scales.
- `maestro`, the end-to-end flows, which drive the built app on a simulator.
- `app.config.ts`, the app's name, identifiers and native configuration, from which Expo generates the `ios` and `android` projects.

## Running it

You need Xcode for iOS or Android Studio for Android.

```bash
pnpm --filter mobile ios       # builds a development build and opens it in the iOS simulator
pnpm --filter mobile android   # the same on an Android emulator
pnpm --filter mobile start     # only the bundler, for a development build already installed
```

To run the end-to-end flows, install [Maestro](https://maestro.dev), start the app on a simulator and the backend with `pnpm env:start backend`, then:

```bash
pnpm --filter mobile e2e
```

## Settings

The app reads these at build time, from the environment or `mobile/.env`, which git ignores:

| Variable                            | What it is                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | The Clerk instance people sign in to; required, the app will not start without it        |
| `EXPO_PUBLIC_API_URL`               | The API a store build talks to; in development, this checkout's local API is found alone |
| `EXPO_PUBLIC_SENTRY_DSN`            | Where crashes are reported; without it, nothing is sent                                  |
| `SENTRY_ORG`                        | The Sentry organization an EAS build uploads source maps to                              |
| `SENTRY_PROJECT`                    | The Sentry project an EAS build uploads source maps to                                   |
| `SENTRY_AUTH_TOKEN`                 | The token for that upload, kept as an EAS secret, never committed                        |

## Signing in

People sign in with Clerk's native screens, `AuthView`, which offer what the Clerk dashboard enables, such as Google and email.
Sign in with Apple is off until there is an Apple Developer team: its entitlement needs a signed build, even on the simulator.
To turn it on, set `ios.appleTeamId` and remove `appleSignIn: false` from the Clerk plugin in `app.config.ts`; the App Store requires it beside Google.
The root layout shows `sign-in` to anyone signed out and the `(app)` group to anyone signed in, so no signed-in screen checks for itself.
`useApi` in `src/api/client.ts` calls the API with the person's current Clerk session token.

The Clerk instance needs, once, in its dashboard:

1. **Native applications**: the Native API turned on, and the app registered as `dev.trainwise.app`.
2. **API keys**: the publishable key, which goes in `mobile/.env` as `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.

Native components need a development build, so sign-in does not work in Expo Go.

## Testing

- **Logic** is plain TypeScript with a Vitest spec beside it, `*.spec.ts`, which `pnpm check` runs.
- **Screens and journeys** are Maestro flows in `maestro`, run on a simulator.
  Each starts with `subflows/open-app.yaml`, which opens the app signed out, and points a development build at the local bundler.
  `sign-in.yaml` signs in as one of Clerk's test addresses, so it sends no email, and needs the Clerk instance to sign people in with an email code alone.
