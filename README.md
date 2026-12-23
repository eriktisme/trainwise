<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/brand/src/logo/lockup-dark.svg">
    <img src="packages/brand/src/logo/lockup.svg" alt="TrainWise" height="40">
  </picture>
</p>

**One plan for running, riding and strength.**

TrainWise is a training coach on your phone for endurance athletes who run, ride and lift.
It plans your season around your races, tells you what to train today and why, and adjusts when life gets in the way, but only once you agree.

[Website](https://trainwise.dev) · [Docs](https://docs.trainwise.dev) · [What's new](https://docs.trainwise.dev/reference/whats-new) · [Service status](https://status.trainwise.dev)

<!-- Taken by mobile's Maestro flows on the iOS simulator, with a made-up athlete. -->

![Three screens of the app: today's workout and why it is there, the weeks of a training phase, and a change to the plan waiting to be accepted or declined](.github/readme/app.webp)

## Features

- **[One season plan](https://docs.trainwise.dev/plan/season)**: every run, ride and strength session counts as one body's training, not separate logs.
- **[Today's workout, and why](https://docs.trainwise.dev/plan/today-and-this-week)**: on your phone, even with no signal.
- **[You approve every change](https://docs.trainwise.dev/plan/changes)**: TrainWise proposes, and nothing it suggests changes your plan until you accept.
- **[Race forecasts](https://docs.trainwise.dev/races/forecast)**: a range of what you could likely do, and how sure TrainWise is.
- **[Readiness](https://docs.trainwise.dev/readiness/readiness)**: whether to train as planned today or go easier.
- **[A Coach you can ask](https://docs.trainwise.dev/coach/asking)**: an AI that answers from your own plan and training.
- **[Your watch](https://docs.trainwise.dev/connections/intervals-icu) and [Hevy](https://docs.trainwise.dev/connections/hevy)**: runs and rides reach your watch through Intervals.icu, strength reaches Hevy, and what you did comes back.
- **[Your data stays yours](https://docs.trainwise.dev/getting-started/privacy)**: nothing is read before you agree, and you can export or delete it any time.

## Status

TrainWise is in development and not open to everyone yet: [join the waitlist](https://trainwise.dev) for an invite.
The code is public to read, but it has no license, so it is not open source and gives no permission to reuse it.

## How it works

The app reads and writes its own database on the phone and syncs when it has a connection, so today's workout, the plan and your answer to a change never wait on the network.
A rules-based Training Engine on the server builds and adjusts the plan, and records why it placed each workout.
The Coach explains those reasons and can draft a change, but cannot make one.

| Part                            | Built with                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [`mobile/`](mobile/README.md)   | The app: Expo, React Native and SQLite                                                                                    |
| [`backend/`](backend/README.md) | The API, the Training Engine and the Coach: Cloudflare Workers, Hono, Postgres on Neon, Drizzle and Claude                |
| [`site/`](site/README.md)       | The trainwise.dev home page and waitlist: vinext on Cloudflare Workers                                                    |
| [`docs/`](docs/README.md)       | The docs website for athletes: Mintlify                                                                                   |
| [`console/`](console/README.md) | The private support console: vinext on Cloudflare Workers                                                                 |
| [`packages/`](packages)         | What they share: the contract between app and API, the strength exercises, the brand, the web components and the settings |

Clerk handles sign-in, Sentry collects errors, and Alchemy describes the cloud set-up in TypeScript.

## Run it locally

You need Node 26, pnpm 12, Docker, and Xcode for the iOS simulator or Android Studio for an Android emulator.

The app signs people in with Clerk, so it also needs a Clerk development instance: its publishable key in `mobile/.env`, and its issuer and JWT key in `backend/.env`.
[The app's settings](mobile/README.md#settings) and [the backend's](backend/README.md#outside-services) say how.

```bash
pnpm install
pnpm env:start backend     # the database, the Workers and stand-ins for outside services
pnpm --filter mobile ios   # builds the app and opens it in the simulator
pnpm env:stop
```

By default the Coach runs on a stand-in for Claude locally, so it costs nothing.
[`mobile/README.md`](mobile/README.md#running-it) and [`backend/README.md`](backend/README.md#running-it) have the rest, such as testing and deploying.

## Find your way

- [`PRODUCT.md`](PRODUCT.md): who TrainWise is for, what is in and out of scope, and what it must never do.
- [`GLOSSARY.md`](GLOSSARY.md): the one meaning of each word TrainWise uses for its own ideas.
- [`AGENTS.md`](AGENTS.md): how a change is made here, for people and coding agents alike.
