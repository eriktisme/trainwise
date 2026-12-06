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
