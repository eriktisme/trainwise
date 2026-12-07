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
  Everything under `/v1` is for a signed-in person, and `GET /v1/me` answers with their Athlete, in the shape [`@repo/contracts`](../packages/contracts/README.md) gives it.
- `domain/contexts`, the bounded contexts, described under [Contexts](#contexts).
- `domain/db`, the connection a Worker opens per request, the roles and settings row-level security reads, and the committed migrations.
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

## Contexts

The backend is split into bounded contexts: areas that each own a part of TrainWise, its rules and its tables, so a change to how Workouts are planned cannot quietly break how Activities are recorded.
Seven are planned: `athletes`, `planning`, `training`, `wellness`, `coaching`, `providers` and `sync`.
Each arrives with the first slice that needs it; today only [`athletes`](domain/contexts/athletes/README.md) exists.

A context lives in `domain/contexts/<name>/`, in four layers:

- `domain`, the context's ideas and rules, in plain TypeScript with no I/O, so they can be tested without a database.
- `app`, what the context does, written against ports: interfaces it declares for what it needs from outside, such as a repository.
- `adapters`, which implement those ports, such as with Postgres, and declare the context's tables.
- `queries`, reads that other contexts and the Workers may run.

A Worker or another context reaches a context only through its `index.ts`.

### Schemas

Each context keeps its tables in its own Postgres schema, named after it, such as `athletes.athletes`.
Only that context's adapters touch its schema.
A row that refers to another context's record keeps its ID, without a foreign key, so each context's tables can change without migrating another's.

## Keeping each athlete's data their own

One athlete must never see another's data, even when a query has a bug.
Three walls stand between them, and each holds on its own.

1. **Sessions.** Everything under `/v1` knows which User is asking, as [Sessions](#sessions) describes.
2. **Repositories bound to one athlete.** A repository is made for the User or Athlete of the request, and every query it runs names them; no method takes a user's ID, so code cannot ask for someone else.
3. **Row-level security**, Postgres's own filter, behind the code.

### Row-level security

Every request runs in one transaction, which `Connection.asUser` in `domain/db/connection.ts` opens.
Its first statement takes the role `trainwise_api` and names the signed-in User, in the setting `app.user_id`.
Once the request knows the User's Athlete, it names them too, in `app.athlete_id`.
Both use `set_config` with its last argument `true`, which is the same as `SET LOCAL`: the settings last only until the transaction ends.

Every table carries `athlete_id` and has a policy, a rule Postgres adds to every query on it, that keeps only the rows whose `athlete_id` matches the setting.
A query that forgets to filter by athlete still gets only the signed-in athlete's rows, and a record another athlete owns is answered "not found", the same as one that does not exist.
A transaction that names no athlete sees no rows at all.
The one exception is `athletes.athletes`, where a User becomes an Athlete: its rows also match on `app.user_id`, because a request knows only its User until it has read that row.

`trainwise_api` cannot log in and does not bypass row-level security.
The login the Worker connects as is a different role: locally the server's superuser, and deployed Neon's `neondb_owner`, which owns the tables and, as Alchemy's Neon documentation says of every role Neon makes, may bypass row-level security.
So that login never queries a table itself: `connect` hands out no raw database handle, only `ping` and `asUser`.
The tables are also set to `FORCE ROW LEVEL SECURITY`, so their owner obeys the policies unless it bypasses them outright.
Migrations run as the login, not as `trainwise_api`.

Jobs that span athletes, such as a nightly pass over every athlete's Activities, will need a third role, with its own way in beside `asUser`, logged each time it is used.
None exists yet.

`domain/contexts/athletes/row-level-security.integration.spec.ts` proves the policies hold through the code and login the Worker uses locally, with queries that deliberately forget to filter.
It also proves the athlete is forgotten once a transaction ends, on the same connection.

### Behind Hyperdrive

Deployed, the Worker reaches Neon through Hyperdrive, which shares a pool of connections among many requests.
Hyperdrive pools by transaction: a client keeps one connection for the length of a transaction, and the connection is reset when it goes back to the pool, according to [Cloudflare's documentation](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/).
Since the role and both settings are set inside the request's transaction and end with it, we expect them to hold for every query of that request and never to reach another request's transaction on the same connection.
That is reasoning from the documentation and from the local test of the same property; nothing here has run against Hyperdrive.

Hyperdrive can also cache the answers to reads.
A cached answer is keyed by the query, not by the settings, so a query that forgot to filter could be answered for one athlete with what another athlete's request read.
`alchemy.run.ts` turns caching off for that reason.

## Changing the database

1. Change the context's tables in `domain/contexts/<name>/adapters/tables.ts`, and for a new context export them from `domain/db/schema.ts`.
   Give every table an `athlete_id` and a policy for `trainwise_api`, as the `athletes` tables do.
2. `pnpm --filter backend db:generate` writes the SQL to `domain/db/migrations`.
3. For a new schema or table, `pnpm --filter backend exec drizzle-kit generate --custom --name <name>_access` makes an empty migration; grant `trainwise_api` what it needs there and force row-level security on each table, as `0003_athletes_access.sql` does.
   drizzle-kit writes policies but not grants.
4. Read the SQL, and commit it with the schema.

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
| `domain/contexts` | The bounded contexts, each with its own tables     |
| `domain/db`       | The connection, the roles and the migrations       |
| `domain/platform` | Logging and what else every context shares         |
| `workers/api`     | The API Worker and its `wrangler.json`             |
| `tests/scenarios` | The end-to-end scenarios                           |
