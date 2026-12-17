# Backend

The API the TrainWise app talks to, and the database behind it.

The API is a Hono app on Cloudflare Workers, placed in the same AWS region as the database rather than near the person who sent the request.
A request makes one trip to that region, while the dozens of queries it awaits in turn stay inside it.
Its data lives in Postgres on Neon, reached through Hyperdrive, which keeps a pool of open connections next to the database so a Worker does not pay for a new one on every request.
Work that should not hold up a request, or must survive a failure part-way, runs beside it in the `jobs` Worker, as [Background work](#background-work) describes.
Alchemy deploys all of it from `alchemy.run.ts`.

```mermaid
flowchart LR
  app[TrainWise app] -->|HTTPS| api[api Worker]
  api -->|Hyperdrive| neon[(Neon Postgres)]
  api -.->|after commit, asks for a relay| jobs
  api -->|erasing an account| jobs
  api -->|deletes an erased User| clerk[Clerk]
  jobs[jobs Worker] -->|Hyperdrive| neon
  cron([Cron Triggers]) --> jobs
  jobs -->|relays the outbox| queue[[messages queue]]
  jobs -->|relays measuring| measuring[[measuring queue]]
  jobs -->|relays the Coach's| coaching[[coaching queue]]
  queue -->|each message once| jobs
  measuring -->|each message once| jobs
  coaching -->|one at a time| jobs
  queue -.->|after 3 retries| dead[[dead-letters queue]]
  measuring -.-> dead
  coaching -.-> dead
  dead --> jobs
  jobs --> nightly[[NightlyRun Workflow]]
  jobs --> import[[HistoryImport Workflow]]
  import -->|asks first| budget[(IntervalsBudget)]
  import -->|Activities| icu
  icu -.->|webhooks| api
  api -->|webhook events| jobs
  api -.->|errors| sentry[Sentry]
  jobs -.->|errors, dead letters| sentry
  jobs -->|deletes a person, sends week_closed| posthog[PostHog]
  api -->|OAuth| icu[Intervals.icu]
  jobs -->|Thresholds| icu
  jobs -->|planned Workouts| icu
  api -->|the Coach| gateway[AI Gateway]
  jobs -->|the Coach, unasked| gateway
  gateway --> claude[Claude]
```

## What you will find

- `workers/api`, the API Worker.
  It answers `GET /health` once the database answers, which is what a deploy and the local environment wait for.
  Everything under `/v1` is for a signed-in person, and `GET /v1/me` answers with their Athlete, in the shape [`@repo/contracts`](../packages/contracts/README.md) gives it.
  `DELETE /v1/me` erases their account, as [erasing an account](domain/erasure/README.md) describes.
  `GET /v1/updates` keeps the phone's time zone from its `Time-Zone` header and answers one page of an Update, the Activities changed or removed and, when the phone asks with `?coachTurns=1`, the Coach turns settled since its cursor, every Goal Event, and the Athlete's Availability and Interruptions whole, as [`@repo/contracts`](../packages/contracts/README.md#updates) describes.
  `POST /providers/intervals/webhook` takes Intervals.icu's webhooks, as [`providers`](domain/contexts/providers/README.md#webhooks) describes.
  `POST /webhooks/clerk` takes Clerk's `user.deleted` webhook and erases that User's account, as [a User deleted at Clerk](domain/erasure/README.md#a-user-deleted-at-clerk) describes.
  `POST /v1/coach/messages` sends a message to the Coach and streams its answer back, as [the Coach](#the-coach) describes.
  `POST /v1/scenarios` explores a what-if on a copy of the Season Plan and answers how it compares with the plan as it is, storing nothing, as [the planning context](domain/contexts/planning/README.md#scenarios) describes.
  `POST /v1/commands` takes the changes the Athlete made on the phone, as Commands, and answers each one accepted or refused, as [the sync context](domain/contexts/sync/README.md) describes.
- `workers/jobs`, the jobs Worker, which relays the outbox, handles each message once and runs the nightly Workflow and the Import, as [Background work](#background-work) describes.
- `domain/contexts`, the bounded contexts, described under [Contexts](#contexts).
- `domain/outbox`, the outbox every context records its messages in, and how the jobs Worker relays and handles them.
- `domain/erasure`, erasing an Athlete's account on their request, `DELETE /v1/me`, or when their User is deleted at Clerk, with every context's eraser, described in [its README](domain/erasure/README.md).
- `domain/db`, the connection a Worker opens per request, the committed migrations, which make the roles and policies row-level security needs, and the local Worker login.
- `domain/simulation`, the Synthetic Athletes and their simulated seasons, described in [its README](domain/simulation/README.md).
- `domain/engine`, the Training Engine: a pure library, outside the contexts, that builds a Season Plan from Goal Events, Availability, Interruptions, Zones and recent Training Load, described in [its README](domain/engine/README.md).
- `domain/platform`, what every context shares: the one log shape, `errorIdentity`, which names an error without its message, and `checkSession`, which says who a request is from.
- `tests/scenarios`, the end-to-end scenarios, which drive the running Workers against a real Postgres in Docker.

## Running it

From the repository root:

```bash
pnpm env:start backend   # Postgres in Docker, migrated and seeded, and both Workers in Miniflare
pnpm env:info --json     # each Worker's address
pnpm env:stop
```

Locally there is no Hyperdrive: dev-env passes each Worker `DATABASE_URL`, the address of the environment's own Postgres, logged in as `trainwise_worker` for the API and `trainwise_jobs_worker` for the jobs Worker.

The first start also gives the database the [Synthetic Athletes](domain/simulation/README.md#in-the-local-environment), made-up athletes with a season of Activities, Wellness, and their Thresholds and Zones each, so the app has training to show without anyone's real data.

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

The API calls Clerk itself only to delete the User of an Athlete who erases their account, as [erasing an account](domain/erasure/README.md) describes, with Clerk's Backend API and its secret key:

```bash
CLERK_SECRET_KEY=sk_live_...   # API keys, Secret keys; a secret, never committed
```

Locally, and in every test, that call reaches a fake Clerk, which the fake Intervals.icu's Worker also serves, with a key of its own, so erasing an account locally never deletes a User from a real Clerk instance, even when `backend/.env` holds a deploy's secret key.
To delete Users from the Clerk instance in `backend/.env`, add `CLERK=real` and `CLERK_SECRET_KEY` there and restart the backend.

Clerk tells the API when a User is deleted anywhere else, such as in its dashboard, with a webhook Svix signs, and the API checks the signature with the endpoint's signing secret:

```bash
CLERK_WEBHOOK_SIGNING_SECRET=whsec_...   # Webhooks, the endpoint, Signing Secret; a secret, never committed
```

Locally and in tests it is a fixed local value, `LOCAL_CLERK_WEBHOOK_SECRET` in `tests/fake-intervals/local.ts`, and `signedClerkWebhook` in `tests/clerk.ts` signs a webhook with it as Svix would.

## Intervals.icu

Athletes connect their Intervals.icu account through OAuth, as [`providers`](domain/contexts/providers/README.md) describes.
TrainWise is registered with Intervals.icu as an OAuth app, at `https://intervals.icu/oauth/apply`, signed in as the Athlete who owns it.
It starts as Pending and works only once Intervals.icu approves it; its management page then shows the client ID and secret.
Its redirect URIs are the API's return address, one per place the API runs:

```text
https://api.trainwise.dev/providers/intervals/return
http://127.0.0.1/providers/intervals/return   # local; Intervals.icu ignores the port on a loopback address
```

The API needs four values:

```bash
INTERVALS_CLIENT_ID=...        # the app's management page
INTERVALS_CLIENT_SECRET=...    # the same page; a secret, never committed
INTERVALS_WEBHOOK_SECRET=...   # the webhook secret set on the same page
PROVIDER_TOKEN_KEY=...         # seals stored tokens; Alchemy makes it deployed, and dev-env locally
```

Locally and in tests `INTERVALS_WEBHOOK_SECRET` is a fixed local value, `LOCAL_WEBHOOK_SECRET` in `tests/fake-intervals/local.ts`, which the fake Intervals.icu sends with its webhooks.

The jobs Worker gets the same `PROVIDER_TOKEN_KEY`, to open a token for the [Import](domain/contexts/providers/README.md#importing-history), and Intervals.icu's address, but never the client ID or secret.

Locally the API talks to a fake Intervals.icu, the `intervals` Worker that `pnpm env:start backend` starts from `tests/fake-intervals`, so a phone connects with no app registered.
Each token the fake hands out carries the account and scope it was granted, so a phone stays connected after the backend restarts, while what the fake was sent, such as uploaded Activities, starts empty again.
It stays on the fake one even when `backend/.env` holds `INTERVALS_CLIENT_ID` and `INTERVALS_CLIENT_SECRET` for a deploy, so a copied `.env` never sends local work to the real Intervals.icu.
To use the real one locally, also add `INTERVALS=real` to `backend/.env` and restart the backend.
A test environment always uses the fake one, whatever `backend/.env` says, because the manifest's `testSettings` mark it as a test.

## Hevy

Athletes connect Hevy through OAuth, as [Sending strength sessions to Hevy](domain/contexts/providers/README.md#sending-strength-sessions-to-hevy) describes.
TrainWise is registered with Hevy as an OAuth app, at `https://developers.hevy.com/apps`, by an owner with Hevy Pro; Athletes who connect need no Pro.
Its scopes are `read-workout` and `modify-routine`, fixed when the app is made, and Hevy reviews it before anyone but its owner can connect.
Its redirect URI is the API's return address, and its webhook URL where Hevy says a workout was saved:

```text
https://api.trainwise.dev/providers/hevy/callback
https://api.trainwise.dev/providers/hevy/webhook
```

Both Workers need two values, since the jobs Worker renews each Athlete's access token, which lasts an hour, and the API checks each webhook's signature with the secret:

```bash
HEVY_CLIENT_ID=...       # the app's page at developers.hevy.com
HEVY_CLIENT_SECRET=...   # the same page; a secret, never committed
```

They also get Hevy's addresses: `HEVY_URL`, its API, `https://api.hevyapp.com` deployed, and `HEVY_AUTH_URL`, its OAuth pages and token endpoint, `https://hevy.com`.
Locally and in tests both point at the fake Hevy, which the same `intervals` Worker serves, with `HEVY_AUTH_URL` under its `/hevy` path, and with its own client, `FAKE_HEVY_CLIENT` in `tests/fake-intervals/hevy.ts`, even when `backend/.env` holds the deploy's.
To use the real Hevy locally, add `HEVY=real`, `HEVY_CLIENT_ID` and `HEVY_CLIENT_SECRET` to `backend/.env` and restart the backend; Hevy accepts `http://localhost` redirect URIs for development, but sends webhooks only to a public address.

## PostHog

The app sends product events to PostHog EU Cloud, as [`mobile/README.md`](../mobile/README.md#product-events-and-feature-flags) describes, tied to the Athlete's Clerk user ID.
When an account is erased, the jobs Worker deletes that PostHog person with every event the app sent, through PostHog's private API, as [erasing an account](domain/erasure/README.md) describes.
The server sends PostHog nothing about an Athlete unless their iPhone allows tracking for TrainWise: the app sends the setting with `setTrackingChoice`, and every server-side event takes the user ID it is sent under from `trackedUserOf`, which answers none for a denied choice, an Athlete whose phone never sent one, or a Synthetic Athlete, as [Tracking choice](domain/contexts/athletes/README.md#tracking-choice) describes.
So events about an Athlete stop once the app, back in front after they turned tracking off, has sent the change, and erasing the account deletes the choice with the Profile.
It is the jobs Worker, not the API, because both ways an account is erased, Delete my account and a User deleted at Clerk, reach it there.

The jobs Worker sends one event of its own, because an Athlete can follow the plan for weeks with Workouts reaching the watch through Intervals.icu and never open the app.
When matching judges a Week as it closes, as [Kept Weeks](domain/contexts/planning/README.md#kept-weeks) describes, it records a `week closed` message, and the jobs Worker sends PostHog `week_closed`, tied to the Clerk user ID the app's events are, so both join on one person.
Its only property is `kept`, true or false; never the Training Load, the hours or the share behind it, and GeoIP is off, as on the phone.
It is timed at the judgement, usually soon after 04:00 on the Monday after the Week where the Athlete is, rather than at the Week's own Monday, so the Week lands in the retention period after the one it was trained in.
The tracking choice is read when the message is handled, so a choice changed since the Week closed counts.
A PostHog that is down or busy rolls the message back for the queue to retry; the send and the record that the message was handled share a transaction, so a message handled already sends nothing again, and the event's `uuid` is the message's ID, made from the Athlete and the Week, so PostHog also keeps one of an event that arrived twice after a timeout.

It needs five values:

```bash
POSTHOG_API_URL=https://eu.posthog.com       # PostHog EU's private API; set by the deploy
POSTHOG_PROJECT_ID=...                       # the project's ID, a number, in its settings
POSTHOG_PERSONAL_API_KEY=phx_...             # a personal API key for that project with only Person, Write; a secret
POSTHOG_CAPTURE_URL=https://eu.i.posthog.com # where events are sent; set by the deploy
POSTHOG_PROJECT_KEY=phc_...                  # the project API key, the app's EXPO_PUBLIC_POSTHOG_KEY, which may only send events
```

In every test the jobs Worker reaches a fake PostHog, which the same `intervals` Worker serves, with keys of its own, `FAKE_POSTHOG_KEY` and `FAKE_POSTHOG_PROJECT_KEY` in `tests/fake-intervals/posthog.ts`.
Locally it has no keys, so erasing an account and closing a Week skip the call, even when `backend/.env` holds the deploy's keys.
To reach a real project locally, add `POSTHOG=real`, `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_KEY` to `backend/.env` and restart the backend.
Deployed, every one is required, so a deploy without them fails rather than erases accounts that leave a person behind.

## The Coach

The Coach answers an Athlete's questions about their plan, from the reasons the Training Engine recorded and what they recorded, and drafts Proposals when they ask for a change.
How it answers, its tools and its Spend Cap are in [`coaching`](domain/contexts/coaching/README.md).

It reaches Claude through Cloudflare AI Gateway, as a thin pass-through with logging off, so no prompt or answer is kept outside TrainWise's database.
The gateway holds the Anthropic key itself, as a Provider Key in Secrets Store, which Cloudflare calls Bring Your Own Key, so no Worker ever holds it.
The API Worker gets two values, and the jobs Worker the same two, since it runs the Coach when it [prepares a Proposal on its own](domain/contexts/coaching/README.md#when-the-coach-acts-on-its-own):

```bash
CLAUDE_URL=https://gateway.ai.cloudflare.com/v1/<account>/trainwise-coach/anthropic   # made by the deploy
AI_GATEWAY_TOKEN=...   # an API token with AI Gateway Run, sent as cf-aig-authorization; a secret
```

The deploy creates the gateway, with authentication on and logging and caching off; adding the Anthropic key to it is done by hand, as [`first_deploy.md`](first_deploy.md) describes.
Alchemy cannot yet turn on the gateway's BYOK only setting, so that is done by hand too: without it, a gateway with no key bills Cloudflare's own credits, and with none bought every call ends `402 payment_defaulted`.
The spend cap and the stored Conversations stay in TrainWise's code, so moving off the gateway changes only `CLAUDE_URL`.

Locally and in tests `CLAUDE_URL` points at the fake Claude, which the same `intervals` Worker serves at `/anthropic/v1/messages`, so nothing calls the model or spends on it.
It follows a script in the message, described in `tests/fake-intervals/claude.ts`, so a test can call each tool and read what it returned.
To ask the real Claude locally, add `CLAUDE=real`, `CLAUDE_URL` and `AI_GATEWAY_TOKEN` for a gateway of your own to `backend/.env` and restart the backend; every message then spends.

A change to the Coach's instructions, tools or model is scored against the Synthetic Athletes first, with `pnpm --filter backend coach:eval`, as [Scoring the Coach](domain/contexts/coaching/README.md#scoring-the-coach) describes.

## Contexts

The backend is split into bounded contexts: areas that each own a part of TrainWise, its rules and its tables, so a change to how Workouts are planned cannot quietly break how Activities are recorded.
Seven are planned: `athletes`, `planning`, `training`, `wellness`, `coaching`, `providers` and `sync`.
All seven exist: [`athletes`](domain/contexts/athletes/README.md), [`coaching`](domain/contexts/coaching/README.md), [`planning`](domain/contexts/planning/README.md), [`training`](domain/contexts/training/README.md), [`wellness`](domain/contexts/wellness/README.md), [`providers`](domain/contexts/providers/README.md) and [`sync`](domain/contexts/sync/README.md).

A change the Athlete makes in the app arrives as a Command, which `sync` hands to the context that owns it.
[Adding a Command](domain/contexts/sync/README.md#adding-a-command) shows the five places a new one touches.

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
Its first statement takes the User's advisory lock and, in the same round trip, names the signed-in User in the setting `app.user_id`, with `set_config` and its last argument `true`, which is the same as `SET LOCAL`: the setting lasts only until the transaction ends, and a query outside a transaction sees no User and so no rows.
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

The `roles` migration also revokes `EXECUTE` from `PUBLIC` on every function the owner makes from then on, since Postgres grants it by default.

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

The roles are made by the `roles` migration, `domain/db/migrations/20261207080635_roles`.
It assumes one login, the owner, runs every migration: the login that creates a role administers it, and another login could not change it later.
A second login running them fails with "permission denied to grant role".

Deployed, `alchemy.run.ts` generates a password for `trainwise_worker`, sets it with `ALTER ROLE` as the owner after the migrations, and points Hyperdrive at that login rather than the owner.
It sends the password itself: Neon refuses a SCRAM-SHA-256 verifier with "Neon only supports being given plaintext passwords", because its control plane keeps every role's password, which is how its console shows and resets one.
The statement may stay in `pg_stat_statements`, which only the owner can read, and the owner can reset the password anyway.
The role is made in SQL, not with Alchemy's `Neon.Role`, because Alchemy's documentation says every role Neon's API makes is a member of `neon_superuser`.
Membership alone does not bypass row-level security, since `BYPASSRLS` is not inherited, but a member can `SET ROLE neon_superuser`, which does.
Locally, Postgres makes the login with its local password when its data directory is first made (`domain/db/local-worker-login.sql`), so the Worker can answer `/health` before any migration runs.
A local database made before that file existed has the login without the password, so every `pnpm env:start backend` sets it again as the owner.

The first deploys ran the migrations on Neon, so `neondb_owner` may `CREATE ROLE` and `GRANT trainwise_api TO trainwise_worker` on Postgres 17.
The rest is reasoning until a deploy gets past the password step:

- that `neondb_owner` may set a role's password with `ALTER ROLE`;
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

Of `athletes.athlete_profiles` it reads only `athlete_id` and `time_zone`, for the hourly run's matching.
Of `planning.goal_events` it reads only `athlete_id` and `date`, so the nightly and hourly runs find who has a Goal Event ahead without seeing what it is.
It also reads three columns of `providers.imports`, `athlete_id`, `status` and `advanced_at`, under the same kind of policy, so the hourly sweep can find a stalled Import without seeing anything else about it, as [`providers`](domain/contexts/providers/README.md#importing-history) explains.

`athletes.real_athlete_ids()` runs as its caller, so the role's policy on `athletes.athletes` filters it as well, and either one alone keeps Synthetic Athletes out.
The row-level security spec holds `trainwise_jobs` to the same catalogue checks as the Worker, and fails on:

- anything it can reach that is not a table it may only read, with row-level security, forced, and no rule;
- a view, materialized view or foreign table it can read, unless the view is `security_invoker`;
- a policy applying to it, directly, through `PUBLIC` or through a role it holds, whose expression is anything but the `athlete_id IN (SELECT athletes.real_athlete_ids())` match, or, on `athletes.athletes` only, `NOT synthetic`;
- membership in any other role, or a SECURITY DEFINER function it can call;
- `athletes.real_athlete_ids()` changed from what `0006_synthetic_athletes_access.sql` made: its body, SECURITY INVOKER, no `SET`, and its owner.

The jobs Worker's login holds the role the way it holds the relay's, never inherited, as [Background work](#background-work) describes, and uses it to find the User of the Athlete a job acts for and, for the nightly run, which Athletes are connected.
The spec in `domain/simulation` proves the policies with `SET ROLE`.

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

An adapter that cannot read a Provider's answer throws `UnknownShape`, whose code names the answer, such as `intervals.activity`, and whose fields name where it broke, from zod's issues.
`errorIdentity` writes them as `UnknownShape intervals.activity at icu_average_watts, icu_intervals.*.average_watts`: the paths of the fields, with an item's index as `*`, and at most five of them, never a value from the answer.

## Background work

Some work must happen because something changed, without holding up the request that changed it, and must happen even if a server fails part-way, such as bringing in an Athlete's history once they connect Intervals.icu.
It must also happen once: an Activity imported twice would count its Training Load twice.
The jobs Worker does that work, beside the API, from messages the API leaves in Postgres.
It handles nineteen kinds of message: `intervals connected`, which starts the [Import](domain/contexts/providers/README.md#importing-history) of an Athlete's history, `sync thresholds`, which copies an Athlete's Thresholds and Zones from Intervals.icu, as [`providers`](domain/contexts/providers/README.md#thresholds-and-zones) describes, `sync activity` and `catch up activities`, which bring Activities in as [Syncing Activities](domain/contexts/providers/README.md#syncing-activities) describes, `check intervals access`, which reads the Athlete's account once and marks the Connection [lost](domain/contexts/providers/README.md#a-lost-connection) only if Intervals.icu refuses, `season plan inputs changed`, which drafts the Athlete's Season Plan again, as [`planning`](domain/contexts/planning/README.md#drafts-after-a-change) describes, `deliver workouts`, which sends the approved Workouts of the next seven days to the Athlete's Intervals.icu calendar, and their next strength sessions to Hevy, as [Sending Workouts to the watch](domain/contexts/providers/README.md#sending-workouts-to-the-watch) describes, `sync hevy workouts`, which reads the workouts the Athlete finished in Hevy, as [Sending strength sessions to Hevy](domain/contexts/providers/README.md#sending-strength-sessions-to-hevy) describes, `match activities`, which matches the Athlete's Activities to their Workouts, as [`training`](domain/contexts/training/README.md#matching-activities-to-workouts) describes, and judges each Week closed since kept or not, as [Kept Weeks](domain/contexts/planning/README.md#kept-weeks) describes, then offers [more Availability](domain/contexts/planning/README.md#more-availability) after two Weeks well over plan, and asks for the Season Plan to be drafted again when Activities stored late fall before an approved plan's first day, as [A late Activity](domain/contexts/planning/README.md#a-late-activity) describes, `measure activities`, which works out what a list of Activities never carries, as [Measuring Activities](domain/contexts/providers/README.md#measuring-activities) describes, `sync wellness`, which brings in the Athlete's sleep, resting heart rate and heart-rate variability, as [Wellness](domain/contexts/providers/README.md#wellness) describes, `workout missed` and `workout no longer missed`, which answer the Missed Workouts of that Workout's Week with a Proposal, `answer missed workouts`, which answers every Week with open Missed Workouts again after any approval, as [`planning`](domain/contexts/planning/README.md#missed-workouts) describes, `update forecasts`, which works out the Athlete's Forecasts again, as [`planning`](domain/contexts/planning/README.md#forecasts) describes, and then offers recovery from a Goal Event just raced, as [Recovery after a race](domain/contexts/planning/README.md#recovery-after-a-race) describes, `erase account`, which erases the account of a User deleted at Clerk, as [erasing an account](domain/erasure/README.md#a-user-deleted-at-clerk) describes, `prepare proposal`, which has the Coach prepare a Proposal for an Insight on its own, as [`coaching`](domain/contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes, `week closed`, which sends PostHog whether a Week was kept, as [PostHog](#posthog) describes, and `noop`, which does nothing and exists for the tests.

### The outbox

A message is a row in `outbox.messages`, written by `recordMessage` in `domain/outbox` in the same transaction as the change it announces.
If the change rolls back, so does the message, and a message is never written for a change that did not happen.
It carries the Athlete's ID, a type and a payload of IDs and plain values, never a person's data, since it waits in Cloudflare's queue for up to 4 days.

### Relaying it to the queue

The jobs Worker sends every message not yet relayed to the `messages` queue, oldest first, 100 at a time, and marks them relayed in the transaction that locked them with `FOR UPDATE SKIP LOCKED`.
A `measure activities` message, and a `sync wellness` message of the Import's history, which takes the [background lane](domain/contexts/providers/README.md#the-request-budget), goes to a queue of its own, `measuring`, since a queue hands its messages to one consumer a batch at a time, and a message an Athlete waits on, such as a new run, would otherwise wait behind seconds of measuring.
A `prepare proposal` message goes to a queue of its own too, `coaching`, one at a time, since the Coach's turn may take minutes, longer than a batch of others may wait behind it.
A `season plan inputs changed` message is sent with a delay, so a burst of changes settles before it drafts.
A crash after sending and before the commit sends those messages again on the next run, which the next step makes harmless.

A relay starts in two ways.
Right after a request's transaction commits, if it recorded a message, the API asks the jobs Worker to relay, so the message reaches its handler without waiting for the hour.
And the hourly Cron Trigger, `0 * * * *`, relays whatever those requests missed, then marks failed any Import that has not moved on for 2 hours.
Last, it records a `match activities` message for every real Athlete with an approved Season Plan whose day reached 04:00, in their own [time zone](domain/contexts/athletes/README.md#time-zone), since the run an hour before, and then an `update forecasts` message for every one with a Goal Event ahead and no approved Season Plan, whose matching would otherwise ask for it, so their [Forecasts](domain/contexts/planning/README.md#forecasts) move to their new day; each ask relays its own messages and fails on its own.
That step runs last and on its own: if it fails, the relay and the sweep have already run, and one Athlete's failure is logged as `daily matching not asked` and reported to Sentry while the others are still asked.
Each of those messages has an ID made from the Athlete and their day, so a repeated run records nothing new.
Matching at each Athlete's own 04:00 rather than at one time for everyone marks yesterday's Workout missed early in their morning, after most late watch syncs, as [`training`](domain/contexts/training/README.md#matching-activities-to-workouts) describes, and costs one query across athletes an hour, on a database the relay wakes every hour anyway, and one matching a day per Athlete with a zone, besides the nightly one.

The API asks through a service binding, `JOBS`, to the jobs Worker's `Relay` entrypoint, so the jobs Worker needs no public address.
A second binding, `WEBHOOKS`, to its `IntervalsWebhooks` entrypoint, hands it Intervals.icu's webhooks, since only the jobs Worker's login can find every Athlete one names.
A third, `CALENDAR`, to its `IntervalsCalendar` entrypoint, deletes TrainWise's events still to come from an Athlete's Intervals.icu calendar before they disconnect, since only the jobs Worker holds `IntervalsBudget`.
`recordMessage` only marks the request's transaction, and `connect` asks for the relay once that transaction commits, never inside it, so a relay never sees a message whose change could still roll back.
The request does not wait for the relay: it runs in `waitUntil`, and a failure is logged and reported to Sentry as `relay nudge`, while the request still answers.
A failed or lost request only delays its message until the hourly run, since the message is already committed and waiting.
A message a handler records, such as the `season plan inputs changed` a Sync of changed Thresholds records, is relayed the same way once the batch it came in is handled.
Two relays at once, such as two requests close together, never send the same message twice, since each locks the rows it takes with `FOR UPDATE SKIP LOCKED` and the other skips them.

A run every minute instead would bound the wait without the binding, but it would keep Neon's compute awake around the clock, where it otherwise sleeps after 5 idle minutes; that is reasoning from Neon's documented scale-to-zero, not a measurement.
The hour's first relay therefore usually wakes the compute, and Hyperdrive gives up on reaching it after 15 seconds, which a slow wake sometimes passes, failing with `Failed query: begin`.
So the hourly relay tries once more, after an `hourly relay failed, trying again` log line and a warning in Sentry, and only a second failure fails the run; that the second try finds the compute awake is reasoning from production's timings, where the slowest wake that worked took 13 seconds, not a measurement.
Even then, the sweep of stalled Imports and the 04:00 asks still run, each on its own connection, and the run fails only after them, so a relay that failed never costs an Athlete their morning matching.

### Handling each message once

Cloudflare Queues deliver a message at least once, so the same message can arrive twice.
`handleOnce` runs the message's handler and inserts its ID into `outbox.handled_messages` in one transaction.
A second delivery finds the ID already there, counts itself in `duplicates` and does nothing else.
A handler that throws rolls back its work and its record together, and the message is retried.

That holds only for what the handler writes in that transaction.
A handler that calls another service, such as Intervals.icu, must make that call safe to repeat, since a failure after the call and before the commit repeats it.

### When a message keeps failing

A handler throws `RetryLater` for a failure that passes, such as Intervals.icu rate limiting or not answering.
The queue retries it up to 20 times, each after a wait that is never zero: as long as the Provider's `Retry-After` asks, or else a backoff that doubles from a minute up to an hour, so the tries span about a day.
It is logged as `message delayed`, and only once the queue gives up does it move to the `dead-letters` queue.
Any other failure, such as a bug or a message type no handler knows, is retried a second later, and after 4 tries the jobs Worker sets it aside as dead itself.
Either way, the jobs Worker, which consumes the `dead-letters` queue too, sets the message's `dead_at` in Postgres, logs `message dead`, and reports a `MessageDeadLettered` error to Sentry, named by the message's type and never by its IDs, through the same scrubbing as the API's errors.
When the jobs Worker set it aside itself, the log line's reason and the report name its last failure as the cause, such as `MessageDeadLettered sync-activity < UnknownShape intervals.activity at icu_average_watts`, with a hyphen for each space in the type, so a dead message says why it died.
That report is the alert: a deploy fails without `SENTRY_DSN`, and Sentry emails a new issue, as step 8 of [`first_deploy.md`](first_deploy.md) sets up.
A dead message stays in `outbox.messages` until someone has looked at it; clearing its `relayed_at` and `dead_at` sends it again.

Every queue hands a batch over at once, with `max_batch_timeout` at 0; every retry names its own delay, and `retry_delay`, 60 seconds, covers any that does not.
`RETRY_DELAY_CAP_SECONDS` caps that delay: deployed it is the queue's own 12 hours, and locally 2 seconds, so a test sees a retry finish within its time budget.

### The nightly run

The Cron Trigger `30 3 * * *`, in UTC, starts the `NightlyRun` Workflow, one instance per night, named after its date.
A Workflow retries each step on its own, so a long job with several steps does not start again from the beginning when one step fails.
A second trigger on the same night finds that night's instance and starts nothing.

Its first step forgets messages handled more than 14 days ago, with their handled records, since a duplicate can only arrive while a message is still in the queue, which keeps it 4 days.
It forgets only a message with a handled record, so a message that was relayed and never handled is not lost silently.
Its second step forgets Users erased more than a day ago, as [erasing an account](domain/erasure/README.md#what-is-guaranteed) explains.
Its third step looks for messages relayed and never handled: relayed more than two days ago, neither handled nor dead.
The queue would have handed one over and finished retrying it within about a day, so it was lost, for instance because the queue let it expire, or because the dead-letter consumer failed to mark it dead.
The step clears its `relayed_at`, so the next relay sends it again, and reports a `MessageLost` error to Sentry, named by the message's type and never by its IDs.
Its fourth step keeps Thresholds current: it records a `sync thresholds` message for every real Athlete connected to Intervals.icu, one each, so a failure for one Athlete is retried on its own, and relays them.
It finds them in one query as `trainwise_jobs`, which leaves Synthetic Athletes out, and records each message as its Athlete through `asRealAthlete`, since only an Athlete may add their own; that is a short transaction per Athlete rather than a batch, so every job acts for an Athlete the one same way.
Each message's ID is made from the Athlete and the night's date, so a retried step records nothing new.
Its fifth step does the same for the [nightly catch-up](domain/contexts/providers/README.md#the-nightly-catch-up) of Activities, with a `catch up activities` message each.
Its sixth does it for [wellness](domain/contexts/providers/README.md#wellness), with a `sync wellness` message each for the last 14 days, on the lane an Athlete waits on, since Readiness reads them; the phone's Update asks for each morning's before then.
Its seventh does it for [sending Workouts](domain/contexts/providers/README.md#sending-workouts-to-the-watch), with a `deliver workouts` message each for every real Athlete connected to Intervals.icu or Hevy, so the seven days sent move on with the date.
Its eighth does it for [reading Hevy](domain/contexts/providers/README.md#sending-strength-sessions-to-hevy), with a `sync hevy workouts` message each for every real Athlete connected to Hevy.
Its ninth does it for [matching](domain/contexts/training/README.md#matching-activities-to-workouts), with a `match activities` message each, so a Workout whose day ended with no Activity is marked missed.
Its tenth does it for [Forecasts](domain/contexts/planning/README.md#forecasts), with an `update forecasts` message each for every real Athlete with a Goal Event from two days before on and no approved Season Plan, since matching asks for the others', so each Forecast moves with the days to go, and the last relays them all.
The Thresholds, catch-ups, Delivery and Hevy steps leave out an Athlete whose Connection is [lost](domain/contexts/providers/README.md#a-lost-connection).
The matching step instead asks for every real Athlete with an approved Season Plan, connected or not, since a Workout can be missed without a Connection; `trainwise_jobs` reads of `planning` only who approved one, and whose Goal Events fall when.

### The jobs Worker's login and roles

The jobs Worker logs in as `trainwise_jobs_worker`, through a Hyperdrive of its own, so its login and the API's never share a pool or a password.
The login can log in and holds nothing else: it is `NOINHERIT`, and is granted `trainwise_relay`, `trainwise_jobs`, `trainwise_api`, `trainwise_mirror` and `trainwise_erasure`, each with `INHERIT FALSE`.
Each transaction takes the one role it needs with `SET LOCAL ROLE`, which `Connection.asRelay` does, so a transaction never holds two roles' privileges at once, and `RESET ROLE` leaves it with nothing.

`trainwise_relay` reaches only the `outbox` schema: it reads and deletes messages, sets their `relayed_at` and `dead_at`, and reads, adds, counts and deletes handled records.
It moves every Athlete's messages, Synthetic Athletes' too, because handling one is not counting it.
Its policies are `USING (true)`, because the outbox holds IDs, not training, and it can read no other schema.
The API's role, `trainwise_api`, may only add a waiting message, for its own Athlete, and never read one back: it can write only `id`, `athlete_id`, `type` and `payload`, so it cannot add one already relayed or dead.

When a job must act for an Athlete, or read across them, the login is granted that role the same way, with `INHERIT FALSE`, and the job takes it in its own transaction.
That keeps the rule that a query across athletes runs as `trainwise_jobs` alone, so a job that forgets a filter cannot mix one Athlete's rows with everyone's.

The Import is the first such job, so the login also holds `trainwise_jobs` and `trainwise_api`, both with `INHERIT FALSE`.
`asRealAthlete` in `athletes` finds the Athlete's User in a transaction of its own as `trainwise_jobs`, which never sees a Synthetic Athlete, then opens the Athlete's transaction, which for this login starts with `SET LOCAL ROLE trainwise_api` before naming the User in `app.user_id`.
So a job acting for an Athlete is held to exactly the policies a request from them is, and cannot act for a Synthetic Athlete at all.
The jobs login's connection has no `asUser`, so the type checker refuses jobs code that acts for a User any other way.
`trainwise_mirror` writes an Athlete's Thresholds and Zones, which no other role may, and reads only the IDs it needs to find their rows, as [`athletes`](domain/contexts/athletes/README.md#thresholds-and-zones) explains.
The login holds it with `INHERIT FALSE` too, and `mirrorThresholds` takes it with `SET LOCAL ROLE` inside the Athlete's transaction, after `asRealAthlete` has named their User, so the write is held to that one Athlete.
Seeding gives Synthetic Athletes their Thresholds the same way, acting for each one's User directly, since `asRealAthlete` refuses a Synthetic Athlete by design.
Drafting a Season Plan after a change takes `trainwise_relay` the same way, at the end of the Athlete's transaction, to record the message handled in the transaction that drafted, so the two commit together, as [`planning`](domain/contexts/planning/README.md#drafts-after-a-change) explains.

`trainwise_erasure` deletes every row of one Athlete when they erase their account, and only theirs, and remembers their User for a day, so a session still valid makes them no new Athlete, as [erasing an account](domain/erasure/README.md#the-role) explains; `eraseAthlete` takes it the same way, inside the Athlete's transaction, through the jobs Worker's `Erasure` entrypoint, which the API reaches through its `ERASURE` service binding.

`domain/outbox/row-level-security.integration.spec.ts` proves this through the code and logins the Workers use.
`domain/db/roles.integration.spec.ts` reads the catalogue as the owner, so a change fails it even where no test reads the object:

- a role, a login, or a role that can bypass row-level security, other than the seven it names;
- a membership between them other than the six the Workers need, or one the jobs Worker's login inherits;
- a table without row-level security, forced, even one no role is granted;
- a grant to anyone but `trainwise_api`, `trainwise_erasure`, `trainwise_jobs`, `trainwise_mirror` and `trainwise_relay`, or to `PUBLIC`;
- a rule, other than a view's own, or a trigger, on any table in the app's schemas, since either runs as the table's owner and would act past every grant and policy;
- a login or role with settings of its own, such as a `search_path`;
- an outbox privilege `trainwise_api` holds beyond adding the four columns above;
- a privilege `trainwise_relay` holds beyond the ones listed above, a function it can call, a role it holds, a schema it may use other than `outbox`, or anything it may create;
- any write `trainwise_api` holds on Thresholds and Zones;
- a privilege `trainwise_erasure` holds beyond deleting and reading the column each delete is filtered by, and remembering and forgetting an erased User, a policy of its own not scoped to its Athlete or, in `athletes.erased_users`, to its User or a row older than a day, a function it can call other than `athletes.current_athlete_id()`, a role it holds, or a privilege on a schema other than `USAGE`;
- a privilege `trainwise_mirror` holds beyond writing them, a policy of its own not scoped to its Athlete, a function it can call other than `athletes.current_athlete_id()`, a role it holds, or a schema it may use other than `athletes`.

Postgres gives every role `USAGE` on `public`, so the schema guard reads only what is granted to `trainwise_relay` itself; there it can read and call nothing.

None of this has run on Cloudflare or Neon yet.
That the queues, the consumers, the Workflows, the `IntervalsBudget` Durable Object and the Cron Triggers deploy as `alchemy.run.ts` declares them is reasoning from Alchemy's and Cloudflare's documentation, as is that `neondb_owner` may grant a role `WITH INHERIT FALSE`, which Postgres has allowed since version 16.

### Locally

dev-env runs the jobs Worker as its own service beside the API, in the same `backend` target, so the API's `JOBS` binding reaches it through the environment's own Wrangler registry.
Its queues, Workflows, Durable Object and Cron Triggers live in its one Miniflare process, and it reaches the same Intervals.icu as the API, the fake one unless `INTERVALS=real`.
Only here, where `dev-env.ts` sets `ENVIRONMENT` to `local` over the `production` both `wrangler.json` files hold, so a direct `wrangler deploy` never turns them on, `POST /v1/noop` records a message that does nothing, which tries the whole way from a request to a handler; anywhere else it answers 404.
Likewise the jobs Worker answers `GET /imports/<athlete ID>/<connected at, in milliseconds>` with the state of that Import's Workflow, which a test waits on before it asserts what the Import did not do.
Nothing fires a Cron Trigger on its own locally; ask for one by its expression on the jobs Worker's address from `pnpm env:info --json`:

```bash
curl "http://127.0.0.1:<port>/cdn-cgi/local/scheduled?cron=0+*+*+*+*"   # relay the outbox now
```

## Changing the database

1. Change the context's tables in `domain/contexts/<name>/adapters/tables.ts`, with `.enableRLS()` on each, and for a new context export them from `domain/db/schema.ts`.
2. `pnpm --filter backend db:generate` writes the SQL to `domain/db/migrations`, as a folder per migration holding `migration.sql` and drizzle-kit's `snapshot.json`.
   The deploy reads only this layout, which drizzle-kit 1.0 writes; Alchemy refuses the older one with a `meta/_journal.json`.
3. For a new schema or table, `pnpm --filter backend exec drizzle-kit generate --custom --name <name>_access` makes an empty migration; write its grants, policies and `FORCE` there, as [the pattern](#the-pattern-a-new-context-copies) shows.
   drizzle-kit writes neither grants nor the function the policies call, so the policies live in SQL too.
4. Read the SQL, and commit it with the schema.

`pnpm env:start backend` applies it locally.
A deploy applies it to Neon before the Workers are updated.

A migration must work with the code that is live when it runs, because the old Workers keep serving until the new ones go live, and phones keep old app versions for weeks.
So a change that would break old code comes in steps, each its own deploy: expand, then move, then contract.
To rename a column, add the new one and write both; then read the new one; then, once no live code or app version uses the old one, drop it.
A migration never drops or renames what the live code still reads, and none is ever run backwards.

## Deploying

A person deploys by starting the Deploy workflow, `.github/workflows/deploy.yml`, from `master`: on GitHub, Actions, Deploy, Run workflow.
Nothing deploys on its own, since a deploy costs money and changes what athletes use.
The workflow is the usual way, so every deploy runs the same way from the same commit history.
A person can also deploy from `backend/` with `pnpm exec alchemy deploy --stage prod`, after copying `backend/.envrc.example` to `backend/.envrc` and running `direnv allow`.
It reads each value the workflow gets from the `production` Environment from the `TrainWise` vault in 1Password, with the 1Password CLI signed in, where [`first_deploy.md`](first_deploy.md) keeps them.
Its `ALCHEMY_STATE_PASSPHRASE` must be the one production already uses, or every secret in Alchemy's record is lost.
The workflow runs `alchemy deploy --stage prod --detect-drift --yes`, which first looks for drift, anything changed in Cloudflare or Neon by hand since the last deploy, and puts it back, then applies the plan without asking.
Repair puts each resource back to the last deploy's config, not the new one, so when a hand change has to stay, such as the Secrets Store that adding the Coach's Anthropic key attaches to its gateway, the config is changed to match and deployed once with Repair drift turned off; after that the new config is what drift is measured against.
It then waits for `GET https://api.trainwise.dev/health` to answer.
Two deploys never run at once: a second waits for the first.

Only the `prod` stage is deployed.
Every other stage, such as `alchemy deploy --stage staging`, gets its own copy of every resource, with its own Neon project.

### Going back

A deploy runs migrations before the new Workers go live, so a migration that breaks the live code breaks production in between, and phones keep running old app versions for weeks.
So the database only ever changes in a way the live code survives, as [Changing the database](#changing-the-database) describes.
Going back means running the workflow on an earlier commit's code, by reverting on `master` and deploying; a migration is never run backwards, and a revert keeps any migration file that has already run.
For data a deploy has damaged, Neon's point-in-time restore is the last resort.

### Setting it up

The workflow runs in a GitHub Environment named `production`, which only `master` may deploy to and which holds everything the deploy needs.
The repository's plan does not allow required reviewers on a private repository, so starting the workflow is the approval; only people with write access can start it.

[`first_deploy.md`](first_deploy.md) walks through filling it in, step by step: the Cloudflare token and its permissions, the Neon API key, the Intervals.icu and Hevy apps, the production Clerk instance, the state passphrase and Sentry.
Values that are secret, such as the tokens and the passphrase, are Environment secrets; the rest, such as the Clerk issuer and its public key, are Environment variables.
They reach only the deploy step, never the install before it, so no dependency's install script can read them.

The Cloudflare token is limited to the permission groups `alchemy.run.ts` needs, on the one account and the `trainwise.dev` zone.
That list is worked out from what `alchemy.run.ts` and Alchemy's state store create, including the [edge rules](#at-the-edge); the first deploy confirms it, since a missing one fails the deploy with Cloudflare's error.

Alchemy's record of what is deployed holds secrets, such as the owner's connection details and `trainwise_worker`'s password, so it encrypts each one with `ALCHEMY_STATE_PASSPHRASE` before writing it.
Losing the passphrase loses every secret in the record, which a deploy would then have to make again.
`@alchemy.run/neon` (2.0.0-beta.88) returns `Neon.Project`'s `connectionUri` and `pooledConnectionUri` as plain strings, so the record would hold the owner's password in plaintext twice, and anyone who could read it could sign in as the owner, past row-level security.
`patches/@alchemy.run__neon@2.0.0-beta.88.patch` returns both as `Redacted`, as the package already returns `origin.password`, so the passphrase encrypts them too.
pnpm fails the install when a patch no longer applies, so an upgrade of `@alchemy.run/neon` brings this back into view: drop the patch once Alchemy marks both as secrets itself, or move it to the new version.

### Looking before deploying

From `backend/`, with your own Alchemy profile, `pnpm cloud:plan` shows what a deploy would change without changing anything.
The first time, sign Alchemy in to both accounts, and set up `backend/.envrc` as above, since the plan reads the same values a deploy does:

```bash
pnpm exec alchemy profile edit --add Cloudflare   # OAuth in the browser, or an API token
pnpm exec alchemy profile edit --add Neon         # a Neon API key
```

### What a deploy makes

The API is served at `https://api.trainwise.dev`, a Workers custom domain in the `trainwise.dev` zone of the same Cloudflare account, and the deploy prints it as `apiUrl`.
The deploy makes the DNS record and the certificate itself, and turns the `workers.dev` address off.
It also makes the DNS records the production Clerk instance asks for, listed in `CLERK_DNS` in `alchemy.run.ts`, with Cloudflare's proxy off, since Clerk verifies each by looking it up; a record added in the dashboard for any other name is left alone.
The jobs Worker gets no address at all: `workersDev` is off, since only its Cron Triggers, its queues and the API's service binding call it.
Alchemy keeps its record of what is deployed in the Cloudflare account, so every deploy sees the same state.

### Reading production's logs

When something goes wrong for an athlete, the API's and the jobs Worker's logs say why.
The repository's `.mcp.json` gives Claude Code a Cloudflare connection of its own, `cloudflare-trainwise`, so an agent can read them.
It is kept apart from any Cloudflare connection you use for other work, because each connection signs in to the accounts it was allowed when it was set up.
The first time, run `/mcp` in Claude Code, choose `cloudflare-trainwise`, and in the browser allow only the account TrainWise deploys to.
Where the consent screen lets you choose permissions, give it read access only: an agent reads logs through it, and a deploy only ever happens through the Deploy workflow.

### Checking the Coach after a deploy

The tests use the fake Claude, so a few things are seen only against production.
On 9 December 2026, one conversation of three messages, signed in through a one-time Clerk sign-in ticket, confirmed these:

- The gateway passes each call to Claude Opus 5.5 with the stored Provider Key, and the Coach answers in 7 to 11 seconds.
- The prompt cache is read on later messages of a Conversation: the Claude Console's usage showed cache-read tokens for `claude-opus-5-5`.
- A call answered by any model other than Opus 5.5 is no longer possible, since the Coach sends no server-side fallback.

On 14 December 2026, a real run of the Coach eval (`coach:eval --real`, see [`domain/contexts/coaching/README.md`](domain/contexts/coaching/README.md)) through the same gateway confirmed the one thing left, whether the prompt cache survives the Coach raising its effort:

- When the Coach drafts a Proposal and raises its effort from low to high for the rest of the turn, the next call still reads from the prompt cache: 4,995 tokens in the "moving a Workout" situation, about the size of the instructions and tools that the turn's first call wrote.
  We read that as the instructions and tools surviving the change, while the messages are written to the cache again; the run shows the token counts, not which blocks they came from.

The whole run, 9 situations, cost $0.44.

The gateway logs nothing for a call that succeeds, as its logging is off, so cache use is read in the Claude Console, not in Cloudflare.
Clerk's Backend API makes sessions only on a development instance, so a scripted sign-in on production redeems a sign-in ticket through the Frontend API instead.

## Edge rules and budgets

A public address is scanned by bots within hours of going live, and one account in a loop, or one person abusing the API, could run up costs for everyone.
So Cloudflare's edge turns most of that away before it reaches the Worker, and the Worker gives each signed-in athlete a budget for what costs money.

### At the edge

`alchemy.run.ts` owns these rules in the `trainwise.dev` zone, which stays on Cloudflare's Free plan, so they are reviewed in a pull request and applied by the deploy.
It owns the zone's whole custom rules phase and rate limiting phase, not only the API's part: every deploy replaces each phase with exactly the rules in `alchemy.run.ts`, so a rule added in the dashboard is wiped, and a rule for any other hostname in the zone, such as a future site, must be added there.

- On `api.trainwise.dev`, every path the API does not serve is blocked, such as `/.env` or `/wp-login.php`.
  The API serves `/health`, `/providers/intervals/return`, `/providers/intervals/webhook`, `/webhooks/clerk` and everything under `/v1/`, and `workers/api/src/edge.ts` lists them.
  This is an allowlist rather than a list of scanner paths, so a new scanner needs no new rule.
- A request to the API with no user agent is blocked; the app and a browser always send one.
- The paths that need no sign-in, `/health` and `/providers/intervals/return`, are limited to 10 requests from one IP in 10 seconds, and an IP past that is blocked for 10 seconds.
  The Free plan allows one such rule, with a 10 second period and a block action, and its expression may match only the path, not the host, as [Cloudflare's availability table](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability) shows, so the rule applies to those paths on every hostname in the zone.
  The webhooks are left out of this rule, since Intervals.icu may send many events from one address, and the API refuses any webhook without its shared secret or signature before it reaches the database.
- Bot Fight Mode is off, because it can challenge the app's requests and the Free plan cannot exempt them.

No rule challenges a request or filters by country: the app and Intervals.icu cannot solve a challenge, so it would only break them, and athletes travel abroad for races.

`edge.spec.ts` fails when the API registers a route the allowlist would block, so a new route without its entry fails a test rather than production.
The rule expressions and that check are built from the same two lists in `edge.ts`, so they cannot disagree.
The Cloudflare side is reasoning from Alchemy's source and Cloudflare's documentation until the first deploy proves it.
Applying them needs the deploy token's Zone WAF Edit and Bot Management Edit permissions, which [`first_deploy.md`](first_deploy.md) lists with the rest.

### Budgets in the Worker

Each costly operation has a budget per signed-in athlete, counted by a Workers Rate Limiting binding keyed by their Clerk user ID, and declared under `ratelimits` in `workers/api/wrangler.json`:

| Binding                | Routes                                                                                 | Budget      |
| ---------------------- | -------------------------------------------------------------------------------------- | ----------- |
| `UPDATES_LIMIT`        | `GET /v1/updates`                                                                      | 60 a minute |
| `COMMANDS_LIMIT`       | `POST /v1/commands`, each a batch of up to 50 Commands                                 | 60 a minute |
| `INTERVALS_LIMIT`      | Connecting and disconnecting Intervals.icu or Hevy, and erasing an account, six routes | 10 a minute |
| `COACH_LIMIT`          | `POST /v1/coach/messages` that calls the model, which it may several times             | 10 a minute |
| `COACH_REQUESTS_LIMIT` | Every `POST /v1/coach/messages`, waiting on a message another request answers included | 60 a minute |
| `DRAFTS_LIMIT`         | Each `draftSeasonPlan` Command, a Draft the phone asks for                             | 3 a minute  |
| `SCENARIOS_LIMIT`      | `POST /v1/scenarios`, each a what-if the Training Engine plans and forecasts           | 20 a minute |

60 pages of 100 Activities a minute outpaces any history import, and caps what an app stuck in a loop can cost.
10 messages a minute is faster than anyone chats, and the Spend Cap bounds what the Coach costs over a month.
A message sent again while another request answers it, which the app asks every 3 seconds, or one already answered, only reads what is kept, so it spends only the 60, and waiting on a slow answer never ends as too many messages.
A what-if plans the season twice and forecasts every Goal Event, so 20 a minute lets the athlete try one after another while a phone stuck in a loop cannot keep the Worker busy.
Connecting takes two requests, so 10 leaves room to retry, while one athlete cannot get TrainWise's Intervals.icu app throttled for everyone.
The app asks for a Draft only when the Athlete taps for one, and never while one is on its way, so 3 a minute leaves room to ask again after a refusal such as `no availability`, while a phone stuck in a loop stores at most 180 Versions an hour rather than thousands.

An athlete past a budget gets a 429 with `Retry-After` set to the budget's whole period, since the binding does not say when its window ends.
`DRAFTS_LIMIT` counts Commands, not requests, so a Draft past it is refused on its own as `too many drafts`, with a sentence the app shows, and the rest of its batch is handled as usual.
It is not kept in the ledger, so a Draft refused after the app retried a failed send can still be accepted when sent again, and a Command sent again is answered from the ledger without spending the budget.
A limiter outage is reported to Sentry once per request, however many Drafts the batch holds.
Another athlete is unaffected, which `tests/scenarios/budgets.integration.spec.ts` proves against Miniflare's own rate limiter.
If the limiter itself fails, the request goes through and the error is logged and reported to Sentry, so an outage of rate limiting never takes a route down.
Cloudflare counts each budget per location and only roughly, so a budget is a guard against runaway use, not an exact quota.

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
- Webhook secret checks, end to end.

Everything else is a unit test, without Docker:

- The Training Engine and its [golden scenarios](domain/engine/README.md#golden-scenarios).
- Every validation branch and error case of a use case, through its port with an in-memory adapter.
- Contract schemas.
- Mapping a provider's payload, from a recorded fixture.
- Scrubbing, and logic like it.

An integration test never reaches the network.
Clerk, Intervals.icu and Claude are faked at their HTTP boundary, as `tests/clerk.ts` fakes Clerk with a key pair made for each run, so a test fails because the code is wrong and never because a service is down.
Intervals.icu's stand-in, `tests/fake-intervals`, runs as the `intervals` Worker, which a spec that does not need it names in its `without`.
The same Worker stands in for the one Clerk Backend API call the API makes, deleting a User, from `tests/fake-intervals/clerk.ts`.

### Running them

Docker must be running; without it they fail rather than pass with nothing tested.
From the repository root:

```bash
pnpm tests:integration:affected   # the specs your changes since master reach
pnpm tests:integration            # every spec
```

Each Vitest worker runs its files in a lane that dev-env names after the worker, per checkout, so a second run in the same checkout would empty and stop the lanes the first is using, and leave their state files half written.
`tests/scenarios/lanes.ts` therefore holds the checkout for the whole run, in `.dev-env/backend-integration-run.json`, and a second run prints that it waits and starts once the first ends; a run in another worktree has lanes of its own and never waits.

CI runs them on a pull request for the specs its changes reach, from the merge base with master, and on master for every spec.
It splits those specs across 4 runners, each running its share, which `INTEGRATION_SHARD`, such as `2/4`, hands to Vitest's `shard`, so the run stays a few minutes however many specs the backend grows.
Each shard is stopped after 10 minutes, install included.
The `integration tests` check, which branch protection requires, waits for every shard and passes only when all of them did.
A shard that a pull request leaves without a spec passes, since a change may reach fewer specs than there are runners.
Each runner runs one lane at a time, because on its 2-core runner two lanes side by side slowed every file: the health spec took 11.3 seconds with its lane reset, against 9.1 with one lane.

### Keeping them fast

Each spec file has 10 seconds, and a file that takes longer fails, even when every test in it passed.
`tests/scenarios/budget.ts`, a Vitest setup file, measures it and fails the file from an `afterAll` that runs after the spec's own.
A setup file was chosen over a reporter because it fails the file itself, by name, through Vitest's own result, where a reporter can only print a warning or fight Vitest over the exit code.

The budget covers only what the spec decides: importing it, its own hooks and its tests.
It leaves out waiting for a lane slot, and the `startTestEnvironment` call that empties the lane's data, or starts the lane for the first file a lane runs.
Postgres is emptied in place from a snapshot in about 150 ms, so most of a later file's lane reset is restarting the Workers.
That time depends on dev-env and the machine rather than on the spec, so counting it would fail a fast spec on a slow runner.
It stays visible: each file prints a line such as `health.integration.spec.ts: spec 2.0 s of its 10 s budget, lane reset 4.0 s, load 0.4 per core.`

The load is the machine's one-minute load average for each core.
Above 1 the machine runs more than its cores carry, such as another worktree's tests, Metro or an iOS build, and every file slows down whatever its size, so on a laptop the budget then prints that the file went over and leaves it to CI.
CI runs on a runner of its own, where the time says what the file costs, so there a file over the budget always fails.

When a file goes over, make it faster, split it, or move what it checks into a unit test.

A test waits for a positive signal, such as a row or the Import's end, through `waitForRows` and the helpers beside it, never for a fixed time.
Each waits up to `PATIENCE_MS`, 30 seconds, from `tests/jobs.ts`; a passing test stops waiting the moment the signal comes, so the long limit costs nothing and only keeps a busy machine from failing a test the budget would have let through.
A test that must space its steps in time, such as the burst of changes in `season-plan-debounce.integration.spec.ts`, schedules each from when the first began, so a slow request never stretches a gap.
Raising the budget for one file only hides the cost from the next person.

Nothing is retried: Vitest's `retry` is 0 for integration tests.
A test that passes on a second try hides a fault in the code or in the test, so a flaky test is fixed or deleted the same day.

The Workers write to logs of their own, in `.dev-env/backend.<lane>/`, which the next file's lane reset overwrites.
So a file with a failed test prints them after its tests, from `tests/scenarios/worker-logs.ts`, another setup file, and CI's log shows what the jobs Worker did, such as how many matchings the hourly run asked for.

## Layout

| Path                | What it holds                                      |
| ------------------- | -------------------------------------------------- |
| `alchemy.run.ts`    | The cloud set-up: Neon, Hyperdrive and the Workers |
| `dev-env.ts`        | The local environment: Postgres and the Workers    |
| `domain/contexts`   | The bounded contexts, each with its own tables     |
| `domain/outbox`     | The outbox, its relay and handling once            |
| `domain/erasure`    | Erasing an account, with every context's eraser    |
| `domain/db`         | The connection, the migrations and the local login |
| `domain/simulation` | The Synthetic Athletes and their seasons           |
| `domain/engine`     | The Training Engine, which builds Season Plans     |
| `domain/platform`   | Logging and what else every context shares         |
| `workers/api`       | The API Worker and its `wrangler.json`             |
| `workers/jobs`      | The jobs Worker and its `wrangler.json`            |
| `tests/scenarios`   | The end-to-end scenarios                           |
