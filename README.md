# TrainWise

TrainWise is a personal training coach on your phone for endurance athletes who run, ride and lift.
It tells you what to train today and why, brings in what you actually did from Intervals.icu, and adjusts the plan when life gets in the way.
Running, cycling, strength and recovery count as one body's training, not four separate logs.

It is built first for one athlete preparing for a marathon and a long cycling event less than two weeks apart.
The coach explains every suggestion, and nothing changes the athlete's plan without their approval.

## What you will find here

- **The product brief**, [`PRODUCT.md`](PRODUCT.md): what TrainWise is for, who it serves first, what is in and out of scope, and what it must never do.
- **The glossary**, [`GLOSSARY.md`](GLOSSARY.md): the one meaning of each word TrainWise uses for its own ideas, such as Workout, Activity and Season Plan.
- **A mobile app**, in `mobile/`: Expo and React Native, with Expo Router for screens and Uniwind for Tailwind styling.
- **A backend**, in `backend/`: an API on Cloudflare Workers, Postgres on Neon behind Hyperdrive, and the Alchemy stack that deploys them.
- **Shared packages**, in `packages/`: the TypeScript and Vitest settings every workspace extends with the repository's own checks, and the contract, the shapes the app and the API send each other.

## The stack, and why

| Choice                                                 | Why                                                                                                                                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expo and React Native                                  | One TypeScript codebase for iOS and Android that shares types with the backend, with native modules such as Apple Health.                                 |
| Offline-first: SQLite on the phone, synced to Postgres | Today's workout, the plan and the workout player must work out on a run or ride with no signal, and a check-in or an approval never waits on the network. |
| Cloudflare Workers, Hono, Neon Postgres, Drizzle       | The API answers near the person, and Postgres keeps the data relational.                                                                                  |
| Alchemy                                                | The cloud set-up is TypeScript, in the same repository and type-checked with the code it deploys.                                                         |
| Clerk                                                  | Sign in with Apple and Google on the phone, verified on the Worker.                                                                                       |
| Sentry                                                 | Crashes and errors from the phone and the Workers in one place.                                                                                           |
| Vitest and Maestro                                     | Vitest for logic, on both sides; Maestro flows for the app on a simulator.                                                                                |

Sign-in is in place. The foundation does not yet include sync, the Intervals.icu connection, Apple Health or Health Connect, push notifications, Live Activities or wearable integrations.
They are decided, and each arrives with the first feature that needs it.
TrainWise serves individual people: each person owns their own data, and there are no organizations.

## Running it

You need Node 24, pnpm and Docker.
For the app on a simulator, Xcode or Android Studio too.

```bash
pnpm install
pnpm env:start backend   # Postgres and the API, on ports of their own
pnpm env:info --json     # where each service is running
pnpm --filter mobile ios # builds the app and opens it in the iOS simulator
pnpm env:stop
```

Each checkout gets its own ports, through [`@evandam93/dev-env`](https://github.com/eriktisme/dev-env), so several can run side by side.

CI checks every pull request: formatting, keys, boundaries, lint, types, unit tests and the backend integration tests the change reaches, and a pull request merges once every check is green.
A pre-push hook checks the files you changed before they leave your machine.
While working, run only the tests for what you change:

```bash
pnpm --filter backend tests        # one package's unit tests
pnpm tests:integration:affected    # the backend scenarios your change reaches, in Docker
```

To deploy the backend, follow [`backend/README.md`](backend/README.md#deploying).

## How it is laid out

| Path                     | What it holds                                                        |
| ------------------------ | -------------------------------------------------------------------- |
| `PRODUCT.md`             | The product brief                                                    |
| `GLOSSARY.md`            | The meaning of each word in TrainWise's own language                 |
| `mobile/`                | The Expo app                                                         |
| `backend/domain/`        | The heart of the backend: its bounded contexts, database and logging |
| `backend/workers/`       | Every Worker                                                         |
| `backend/tests/`         | The end-to-end scenarios                                             |
| `backend/alchemy.run.ts` | The cloud set-up                                                     |
| `packages/config/`       | Shared TypeScript and Vitest settings, and the repository's checks   |
| `packages/contracts/`    | The request and response shapes the app and the API share            |
| `.claude/skills/`        | How agents working here design screens, write docs and name things   |

The owner also keeps private notes, such as their personal goals and the build plan, in a `.private/` folder that git ignores, so it is not in this repository.
