# Backend

The API the TrainWise app talks to, and the database behind it.

The API is a Hono app on Cloudflare Workers, so a request is answered close to the person who sent it.
Its data lives in Postgres on Neon, reached through Hyperdrive, which keeps a pool of open connections next to the database so a Worker does not pay for a new one on every request.
Alchemy deploys all three from `alchemy.run.ts`.

```mermaid
flowchart LR
  app[TrainWise app] -->|HTTPS| api[api Worker]
  api -->|Hyperdrive| neon[(Neon Postgres)]
  api -.->|errors| sentry[Sentry]
```

## What you will find

- `workers/api`, the API Worker.
  It answers `GET /health` once the database answers, which is what a deploy and the local environment wait for.
  Everything under `/v1` is for a signed-in person, and `GET /v1/me` names who that is.
- `domain/contexts`, where each bounded context will live, in its `domain`, `app`, `adapters` and `queries` layers.
  None exists yet; the first feature adds the first.
- `domain/db`, the Drizzle schema, the connection a Worker opens per request, and the committed migrations.
- `domain/platform`, what every context shares: the one log shape, `errorIdentity`, which names an error without its message, and `checkSession`, which says who a request is from.
- `tests/scenarios`, the end-to-end scenarios, which drive the running Workers against a real Postgres in Docker.

## Running it

From the repository root:

```bash
pnpm env:start backend   # Postgres in Docker, migrated, and the API in Miniflare
pnpm env:info --json     # the API's address
pnpm env:stop
```

Locally there is no Hyperdrive: dev-env passes the Worker `DATABASE_URL`, the address of the environment's own Postgres.

## Sessions

The app signs people in with Clerk and sends each request its Clerk session token.
The API accepts a token only when Clerk signed it, for TrainWise's Clerk instance, and it has not expired; anything else gets a 401.
It checks the signature against Clerk's public key, so no request waits on a call to Clerk.

The API needs two values, in `backend/.env` locally, which git ignores, and in the environment of a deploy:

```bash
CLERK_ISSUER=https://<instance>.clerk.accounts.dev   # the Frontend API URL, on the dashboard's API keys page
CLERK_JWT_KEY="-----BEGIN PUBLIC KEY-----..."        # API keys, Show JWT public key, PEM
```

The tests never reach Clerk: `tests/clerk.ts` makes a key pair per run and signs tokens shaped like Clerk's.

## Changing the database

1. Change `domain/db/schema.ts`.
2. `pnpm --filter backend db:generate` writes the SQL to `domain/db/migrations`.
3. Read the SQL, and commit it with the schema.

`pnpm env:start backend` applies it locally.
A deploy applies it to Neon before the Worker is updated.

## Deploying

Only the `prod` stage is deployed.
Every other stage, such as `alchemy deploy --stage staging`, gets its own copy of every resource, with its own Neon project.

The first time, from `backend/`, sign Alchemy in to both accounts:

```bash
pnpm exec alchemy profile edit --add Cloudflare   # OAuth in the browser, or an API token
pnpm exec alchemy profile edit --add Neon         # a Neon API key
```

Put the production Clerk instance's values in `backend/.env`, as [Sessions](#sessions) describes, and, to report the Worker's errors to Sentry, its DSN:

```bash
SENTRY_DSN=https://...
```

Then:

```bash
pnpm cloud:plan     # what a deploy would change
pnpm cloud:deploy   # shows the plan, asks, and applies it
```

The deploy prints the API's `workers.dev` address as `apiUrl`.
Alchemy keeps its record of what is deployed in the Cloudflare account, so a deploy from another machine sees the same state.

## Testing

The backend has two kinds of tests.
Unit tests, named `*.spec.ts`, run in plain Node with no Docker, so `pnpm --filter backend tests` runs every one of them in seconds.
Integration tests, named `*.integration.spec.ts`, start a real Postgres in Docker and the Workers in Miniflare, Cloudflare's local runtime, through [dev-env](https://github.com/eriktisme/dev-env#readme), and drive them as the app would.
They take seconds each rather than milliseconds, so they are kept for what only the real thing can prove.

### What becomes an integration test

Only what needs real Postgres or the Worker runtime:

- Keeping each athlete's data apart: row-level security, the roles a request runs as, and a check that every table has a policy.
- Migrations applying to an empty database.
- Guarantees that come from Postgres, such as a retried write made harmless by a unique constraint, two writes racing, or a version check refusing a stale write.
- Events crossing contexts, from the outbox through the queue to the handler.
- For each HTTP endpoint or sync command, one test that it works and one that it is refused, signed out or for another athlete.
- Webhook signature checks, end to end.

Everything else is a unit test, without Docker:

- The Training Engine and its golden scenarios.
- Every validation branch and error case of a use case, through its port with an in-memory adapter.
- Contract schemas.
- Mapping a provider's payload, from a recorded fixture.
- Scrubbing, and logic like it.

An integration test never reaches the network.
Clerk, Intervals.icu and Claude are faked at their HTTP boundary, as `tests/clerk.ts` fakes Clerk with a key pair made for each run, so a test fails because the code is wrong and never because a service is down.

### Running them

Docker must be running; without it they fail rather than pass with nothing tested.
From the repository root:

```bash
pnpm tests:integration:affected   # the specs your changes since master reach
pnpm tests:integration            # every spec
```

CI runs them in its `integration tests` job: on a pull request, the specs its changes reach, from the merge base with master, and on master, every spec.
The job, install included, is stopped after 5 minutes.
It runs one lane at a time, because on its 2-core runner two lanes side by side pushed the health spec to 11.3 seconds.

### Keeping them fast

Each spec file has 10 seconds, and a file that takes longer fails, even when every test in it passed.
`tests/scenarios/budget.ts`, a Vitest setup file, measures it and fails the file from an `afterAll` that runs after the spec's own.
A setup file was chosen over a reporter because it fails the file itself, by name, through Vitest's own result, where a reporter can only print a warning or fight Vitest over the exit code.

The clock starts once the file holds its lane slot, so waiting for another run to free one never counts.
It covers emptying the lane's data, importing the spec, its hooks and its tests.
Starting a lane, its containers and Workers, is shared by every file that lane runs, so `tests/scenarios/lanes.ts` starts every lane before the first file, prints how long that took, and no file pays for it.
On a laptop we measured about 6 seconds to start a lane and 3.5 seconds to empty a running one, so this costs each run one extra emptying, done for every lane at once.

When a file goes over, make it faster, split it, or move what it checks into a unit test.
Raising the budget for one file only hides the cost from the next person.

Nothing is retried: Vitest's `retry` is 0 for integration tests.
A test that passes on a second try hides a fault in the code or in the test, so a flaky test is fixed or deleted the same day.

## Layout

| Path              | What it holds                                      |
| ----------------- | -------------------------------------------------- |
| `alchemy.run.ts`  | The cloud set-up: Neon, Hyperdrive and the Workers |
| `dev-env.ts`      | The local environment: Postgres and the Workers    |
| `domain/contexts` | The bounded contexts                               |
| `domain/db`       | The schema, the connection and the migrations      |
| `domain/platform` | Logging and what else every context shares         |
| `workers/api`     | The API Worker and its `wrangler.json`             |
| `tests/scenarios` | The end-to-end scenarios                           |
