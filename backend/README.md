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
  `GET /v1/updates` answers one page of an Update, the Activities stored since the phone's cursor, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
- `domain/contexts`, the bounded contexts, described under [Contexts](#contexts).
- `domain/db`, the connection a Worker opens per request, the committed migrations, which make the roles and policies row-level security needs, and the local Worker login.
- `domain/simulation`, the Synthetic Athletes and their simulated seasons, described in [its README](domain/simulation/README.md).
- `domain/platform`, what every context shares: the one log shape, `errorIdentity`, which names an error without its message, and `checkSession`, which says who a request is from.
- `tests/scenarios`, the end-to-end scenarios, which drive the running Workers against a real Postgres in Docker.

## Running it

From the repository root:

```bash
pnpm env:start backend   # Postgres in Docker, migrated and seeded, and the API in Miniflare
pnpm env:info --json     # the API's address
pnpm env:stop
```

Locally there is no Hyperdrive: dev-env passes the Worker `DATABASE_URL`, the address of the environment's own Postgres, logged in as `trainwise_worker`.

The first start also gives the database the [Synthetic Athletes](domain/simulation/README.md#in-the-local-environment), made-up athletes with a season of Activities each, so the app has training to show without anyone's real data.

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
Each arrives with the first slice that needs it; today [`athletes`](domain/contexts/athletes/README.md) and [`training`](domain/contexts/training/README.md) exist.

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

Every table has row-level security switched on, forced, and policies: rules Postgres adds to every query on the table, which keep only the signed-in athlete's rows.
A query that forgets to filter by athlete still gets only those rows, and a record another athlete owns is answered "not found", the same as one that does not exist.

The Worker connects as `trainwise_worker`, a login that owns no table, cannot bypass row-level security and is a member of `trainwise_api`, the role that holds the grants and that the policies name.
So every query it runs is held to the policies, inside a request's transaction or outside one, even after `RESET ROLE`.
Migrations run as a different login, the owner: locally the server's superuser, and deployed Neon's `neondb_owner`.

Every request runs in one transaction, which `Connection.asUser` in `domain/db/connection.ts` opens.
Its first statement names the signed-in User in the setting `app.user_id`, with `set_config` and its last argument `true`, which is the same as `SET LOCAL`: the setting lasts only until the transaction ends, and a query outside a transaction sees no User and so no rows.
A connection runs one such transaction at a time, and refuses the transaction's handle once its callback has settled.

The database works out the signed-in Athlete from the User itself, in `athletes.current_athlete_id()`, so a policy never trusts an Athlete ID the code chose.
That function runs as its owner to read `athletes.athletes`, with a fixed `search_path`.
The one table matched by User rather than Athlete is `athletes.athletes`, where a User becomes an Athlete.

Each table gets only the privileges the code uses, and a policy per command with an explicit check on what is written.
An Athlete is added and read but never changed, so no request can move its Athlete to another User.

`domain/contexts/athletes/row-level-security.integration.spec.ts` proves all of this through the code and login the Worker uses locally, with queries that deliberately forget to filter.
It also reads the catalogue as the owner, so a mistake fails it even where no test reads the object:

- a table `trainwise_worker` can reach without row-level security, forced;
- a command it is granted on a table without a policy, or with any permissive policy applying to it whose expression is anything but `athlete_id = (SELECT athletes.current_athlete_id())`, or, on `athletes.athletes` only, the `app.user_id` match;
- `TRUNCATE` or `TRIGGER` granted, which row-level security does not hold;
- a view, materialized view or foreign table it can read, unless the view is `security_invoker`;
- a SECURITY DEFINER function it can call other than `athletes.current_athlete_id()`.

`0001_roles.sql` also revokes `EXECUTE` from `PUBLIC` on every function the owner makes from then on, since Postgres grants it by default.

### The pattern a new context copies

A table with athlete data in any context's schema carries `athlete_id` and gets, in that context's access migration:

```sql
GRANT USAGE ON SCHEMA planning TO trainwise_api;
GRANT SELECT, INSERT ON planning.workouts TO trainwise_api;  -- only what the code does
CREATE POLICY workouts_select ON planning.workouts FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
CREATE POLICY workouts_insert ON planning.workouts FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
ALTER TABLE planning.workouts FORCE ROW LEVEL SECURITY;
```

Calling `athletes.current_athlete_id()`, or `athletes.real_athlete_ids()` as [Looking across athletes](#looking-across-athletes) shows, from another schema's policy is the one way a context leans on another's database objects: the function, not the table, so `athletes` can change how it stores Users.
The `SELECT` around it makes Postgres call it once per query rather than once per row.

### Roles and Neon

The roles are made by `0001_roles.sql`.
It assumes one login, the owner, runs every migration: the login that creates a role administers it, and another login could not change it later.
A second login running them fails with "permission denied to grant role".

Deployed, `alchemy.run.ts` generates a password for `trainwise_worker`, sets it with `ALTER ROLE` as the owner after the migrations, and points Hyperdrive at that login rather than the owner.
It sends Postgres the password's SCRAM-SHA-256 verifier, computed by `domain/db/scram-verifier.ts`, never the password, so neither Neon's logs nor `pg_stat_statements` can keep it.
The role is made in SQL, not with Alchemy's `Neon.Role`, because Alchemy's documentation says every role Neon's API makes is a member of `neon_superuser`.
Membership alone does not bypass row-level security, since `BYPASSRLS` is not inherited, but a member can `SET ROLE neon_superuser`, which does.
Locally, Postgres makes the login with its local password when its data directory is first made (`domain/db/local-worker-login.sql`), so the Worker can answer `/health` before any migration runs.
A local database made before that file existed has the login without the password, so every `pnpm env:start backend` sets it again as the owner.

None of the Neon side has run yet; it is reasoning until the first deploy:

- that `neondb_owner` may `CREATE ROLE` and `GRANT trainwise_api TO trainwise_worker` on Postgres 17, and set a role's password with `ALTER ROLE`;
- whether `neondb_owner` bypasses row-level security, which only matters to `athletes.current_athlete_id()`, and is covered either way because `athletes_select` also applies to the owner;
- that Alchemy runs the password step after the migrations and before Hyperdrive, which follows from Hyperdrive taking the step's output as its password.

### Looking across athletes

Synthetic Athletes may live in production, for demos, so anything that looks across athletes, such as a nightly pass over everyone's Activities or a count of athletes, must leave them out, or made-up training would be counted as real.
The database does it, not each query.

Such a query runs as `trainwise_jobs`, a role made by `0006_synthetic_athletes_access.sql` that holds only `SELECT`.
Its policy on `athletes.athletes` keeps only Athletes that are not synthetic, and its policy on every other table keeps only rows whose `athlete_id` is in `athletes.real_athlete_ids()`:

```sql
GRANT USAGE ON SCHEMA training TO trainwise_jobs;
GRANT SELECT ON training.activities TO trainwise_jobs;
CREATE POLICY activities_across ON training.activities FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
```

`athletes.real_athlete_ids()` runs as its caller, so the role's policy on `athletes.athletes` filters it as well, and either one alone keeps Synthetic Athletes out.
The row-level security spec holds `trainwise_jobs` to the same catalogue checks as the Worker, and fails on:

- anything it can reach that is not a table it may only read, with row-level security, forced, and no rule;
- a view, materialized view or foreign table it can read, unless the view is `security_invoker`;
- a policy applying to it, directly, through `PUBLIC` or through a role it holds, whose expression is anything but the `athlete_id IN (SELECT athletes.real_athlete_ids())` match, or, on `athletes.athletes` only, `NOT synthetic`;
- membership in any other role, or a SECURITY DEFINER function it can call;
- `athletes.real_athlete_ids()` changed from what `0006_synthetic_athletes_access.sql` made: its body, SECURITY INVOKER, no `SET`, and its owner.

The role cannot log in yet.
The `jobs` Worker gets a login that is a member of it, as `trainwise_worker` is of `trainwise_api`, logged each time it is used; until then nothing runs across athletes, and the spec in `domain/simulation` proves the policies with `SET ROLE`.

### Behind Hyperdrive

Deployed, the Worker reaches Neon through Hyperdrive, which shares a pool of connections among many requests.
Hyperdrive pools by transaction: a client keeps one connection for the length of a transaction, and the connection is reset when it goes back to the pool, according to [Cloudflare's documentation](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/).
Since `app.user_id` is set inside the request's transaction and ends with it, we expect it to hold for every query of that request and never to reach another request's transaction on the same connection.
That is reasoning from the documentation and from the local test of the same property; nothing here has run against Hyperdrive.
Even if a setting did leak, the Worker's login would still be held to the policies of whichever User it named.

Hyperdrive can also cache the answers to reads.
A cached answer is keyed by the query, not by the settings, so a query that forgot to filter could be answered for one athlete with what another athlete's request read.
`alchemy.run.ts` turns caching off for that reason.

### Errors and Sentry

A database error's message holds the SQL and its parameters, such as a Clerk user ID or an Athlete's ID.
Before an error report leaves for Sentry, `scrubEvent` in `domain/platform/sentry.ts` keeps only a list of fields: each error's class and code, as a log line names it, its stack frames without local variables, the request's method and route pattern, such as `/v1/athletes/:id`, and, of each breadcrumb, only its category, level and time.
User, tags, extra data, the log entry, the fingerprint, request headers, the body and the real path are all dropped, since Sentry's console integration turns every log line into a breadcrumb.

## Changing the database

1. Change the context's tables in `domain/contexts/<name>/adapters/tables.ts`, with `.enableRLS()` on each, and for a new context export them from `domain/db/schema.ts`.
2. `pnpm --filter backend db:generate` writes the SQL to `domain/db/migrations`.
3. For a new schema or table, `pnpm --filter backend exec drizzle-kit generate --custom --name <name>_access` makes an empty migration; write its grants, policies and `FORCE` there, as [the pattern](#the-pattern-a-new-context-copies) shows.
   drizzle-kit writes neither grants nor the function the policies call, so the policies live in SQL too.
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

Alchemy's record of what is deployed holds secrets, such as the owner's connection details and `trainwise_worker`'s password, so it encrypts each one with a passphrase before writing it.
Make one once, keep it in a password manager, and put it in `backend/.env` on every machine that deploys:

```bash
ALCHEMY_STATE_PASSPHRASE=$(openssl rand -base64 32)   # run once, then paste the value
```

Without it a deploy stops; losing it loses every secret in the record, which a deploy would then have to make again.
The passphrase does not cover everything: `@alchemy.run/neon` (2.0.0-beta.88) types `Neon.Project`'s `connectionUri` and `pooledConnectionUri` as plain strings, so the record, kept in the Cloudflare account, holds the owner's password in plaintext twice.
Anyone who can read that record can sign in as the owner, which bypasses row-level security, until Alchemy marks both as secrets.

Then:

```bash
pnpm cloud:plan     # what a deploy would change
pnpm cloud:deploy   # shows the plan, asks, and applies it
```

The API is served at `https://api.trainwise.dev`, a Workers custom domain in the `trainwise.dev` zone of the same Cloudflare account, and the deploy prints it as `apiUrl`.
The deploy makes the DNS record and the certificate itself, and turns the `workers.dev` address off.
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
It runs one lane at a time, because on its 2-core runner two lanes side by side slowed every file: the health spec took 11.3 seconds with its lane reset, against 9.1 with one lane.

### Keeping them fast

Each spec file has 10 seconds, and a file that takes longer fails, even when every test in it passed.
`tests/scenarios/budget.ts`, a Vitest setup file, measures it and fails the file from an `afterAll` that runs after the spec's own.
A setup file was chosen over a reporter because it fails the file itself, by name, through Vitest's own result, where a reporter can only print a warning or fight Vitest over the exit code.

The budget covers only what the spec decides: importing it, its own hooks and its tests.
It leaves out waiting for a lane slot, and the `startTestEnvironment` call that empties the lane's data, or starts the lane for the first file a lane runs.
Postgres is emptied in place from a snapshot in about 150 ms, so most of a later file's lane reset is restarting the Workers.
That time depends on dev-env and the machine rather than on the spec, so counting it would fail a fast spec on a slow runner.
It stays visible: each file prints a line such as `health.integration.spec.ts: spec 2.0 s of its 10 s budget, lane reset 4.0 s.`

When a file goes over, make it faster, split it, or move what it checks into a unit test.
Raising the budget for one file only hides the cost from the next person.

Nothing is retried: Vitest's `retry` is 0 for integration tests.
A test that passes on a second try hides a fault in the code or in the test, so a flaky test is fixed or deleted the same day.

## Layout

| Path                | What it holds                                      |
| ------------------- | -------------------------------------------------- |
| `alchemy.run.ts`    | The cloud set-up: Neon, Hyperdrive and the Workers |
| `dev-env.ts`        | The local environment: Postgres and the Workers    |
| `domain/contexts`   | The bounded contexts, each with its own tables     |
| `domain/db`         | The connection, the migrations and the local login |
| `domain/simulation` | The Synthetic Athletes and their seasons           |
| `domain/platform`   | Logging and what else every context shares         |
| `workers/api`       | The API Worker and its `wrangler.json`             |
| `tests/scenarios`   | The end-to-end scenarios                           |
