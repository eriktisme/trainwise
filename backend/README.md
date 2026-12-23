# Backend

The API the TrainWise app talks to, the database behind it, and the work that happens while the app is closed.

It keeps each athlete's training, builds their Season Plan, brings in what they did from Intervals.icu and Hevy, and answers as the Coach.
What TrainWise does for the athlete is in the [docs for athletes](../docs/README.md), and what each word means in [`GLOSSARY.md`](../GLOSSARY.md).
This README covers how to run, test and deploy the backend, and the rules no single file says.

It is a Hono app on Cloudflare Workers with Postgres on Neon, Postgres because a plan, its Workouts and what was done of them all refer to each other.
Alchemy deploys all of it, from TypeScript that is type-checked with the code it deploys.

```mermaid
flowchart LR
  app[TrainWise app] -->|HTTPS| api[api Worker]
  api -->|Hyperdrive| neon[(Neon Postgres)]
  api -.->|after commit, asks for a relay| jobs[jobs Worker]
  jobs -->|Hyperdrive| neon
  console[support console] -->|service binding| consoleapi[console API Worker]
  consoleapi -->|Hyperdrive, one Athlete at a time| neon
  cron([Cron Triggers]) --> jobs
  jobs -->|relays the outbox| queues[[queues]]
  queues -->|each message once| jobs
  queues -.->|after the retries| dead[[dead-letters queue]] --> jobs
  jobs --> workflows[[nightly run, Import and prepared Proposal Workflows]]
  icu[Intervals.icu and Hevy] -.->|webhooks| api
  jobs -->|Activities, Thresholds, Workouts| icu
  api -->|the Coach| gateway[AI Gateway] --> claude[Claude]
  jobs -->|the Coach, unasked| gateway
  ci[CI's Coach eval] -->|its own key| claude
  api -.->|errors| sentry[Sentry]
  jobs -.->|errors, dead letters| sentry
  consoleapi -.->|errors| sentry
  api -.->|logs and traces| grafana[Grafana Cloud]
  jobs -.->|logs and traces| grafana
  consoleapi -.->|logs and traces| grafana
  jobs -->|week_closed, deleting a person| posthog[PostHog]
  api -->|deletes an erased User, joins the waitlist| clerk[Clerk]
  consoleapi -->|finds a User by email| clerk
  api -->|asks for the season log's confirmation| brevo[Brevo]
  brevo -.->|confirms, unsubscribes| api
  betterstack[Better Stack] -.->|checks every 10 minutes| api
  jobs -->|each run that completed| betterstack
  betterstack --> status[status.trainwise.dev]
```

## Where to start

| Path                | What it holds                                                           |
| ------------------- | ----------------------------------------------------------------------- |
| `workers/api`       | The API Worker: routes, sessions, budgets                               |
| `workers/jobs`      | The jobs Worker: relay, handlers, Workflows, Cron Triggers              |
| `workers/console`   | The console API, which the [support console](../console/README.md) asks |
| `domain/contexts`   | The bounded contexts, each with a README                                |
| `domain/engine`     | The Training Engine                                                     |
| `domain/outbox`     | The outbox, its relay and handling once                                 |
| `domain/erasure`    | Erasing an account                                                      |
| `domain/console`    | The audit log and what the console reads                                |
| `domain/db`         | The connection, the migrations and the roles                            |
| `domain/simulation` | The Synthetic Athletes and their seasons                                |
| `domain/platform`   | Logging, error naming and what else every context shares                |
| `tests`             | The end-to-end scenarios, the fakes and the Coach's scores              |
| `alchemy.run.ts`    | The cloud set-up, with Grafana, Better Stack and PostHog's in `deploy`  |
| `dev-env.ts`        | The local environment                                                   |

## Running it

From the repository root:

```bash
pnpm env:start backend   # Postgres in Docker, migrated and seeded, Loki, and the Workers in Miniflare
pnpm env:info --json     # each Worker's address; never assume a port
pnpm env:stop
pnpm env:reset backend   # wipe the local data
```

The first start gives the database the [Synthetic Athletes](domain/simulation/README.md#in-the-local-environment), made-up athletes with a season of training each, so the app has something to show without anyone's real data.

Nothing fires a Cron Trigger on its own locally, so ask for one by its expression on the jobs Worker's address:

```bash
curl "http://127.0.0.1:<port>/cdn-cgi/local/scheduled?cron=0+*+*+*+*"   # relay the outbox now
```

Each Worker's `wrangler.json` says `production`, and only the local environment overrides it, so the routes and Commands made for tests are never on in a deployed Worker.

## Outside services

Every service in the first table is faked in tests and locally, by one extra Worker, except PostHog, which gets nothing locally.
So a `backend/.env` that holds a deploy's keys never sends local work to a real service, deletes a real Clerk User or spends on the model.
To reach a real one locally, add its switch and its values to `backend/.env`, which git ignores, and restart the backend.
A test environment always uses the fakes.
Where each deployed value comes from is in [`first_deploy.md`](first_deploy.md).

| Service       | What it is for                                   | Switch           | Values it then needs                                                    |
| ------------- | ------------------------------------------------ | ---------------- | ----------------------------------------------------------------------- |
| Clerk         | Erased Users, waitlist, console search           | `CLERK=real`     | `CLERK_SECRET_KEY`                                                      |
| Intervals.icu | Activities, Wellness, Thresholds, the watch      | `INTERVALS=real` | `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET`                        |
| Hevy          | Strength sessions                                | `HEVY=real`      | `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`                                  |
| PostHog       | One product event, and deleting an erased person | `POSTHOG=real`   | `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_KEY` |
| Claude        | The Coach                                        | `CLAUDE=real`    | `CLAUDE_URL`, `AI_GATEWAY_TOKEN`                                        |
| Brevo         | The season log's list, for the waitlist          | none             | none, as it is always fake                                              |

Signing in needs `CLERK_ISSUER` and `CLERK_JWT_KEY` in `backend/.env` whatever the switches say, from a Clerk development instance.

A fake can be told what to do on its own address, which `pnpm env:info --json` lists as `intervals`:

| Request                                                                                                           | What it does                                                         |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GET /_fake/brevo/confirmations`                                                                                  | Shows the confirmation emails it would have sent                     |
| `POST /_fake/brevo/fail` with `{"status": 503, "times": 1}`                                                       | Fails the next ask for a confirmation                                |
| `POST /_fake/turnstile/fail` with `{"times": 1}`                                                                  | Fails the next check that a person sent the waitlist form            |
| `POST /_fake/clerk/waitlist/fail` with `{"status": 503, "times": 1}`                                              | Fails the next join of the waitlist                                  |
| `POST /_fake/clerk/users` with `{"id": "user_synthetic_novice", "email": "novice@example.com", "verified": true}` | Gives a User an email; until then the console's search knows of none |
| `POST /_fake/clerk/users/fail` with `{"status": 503}`                                                             | Fails the console's next search by email                             |

### Connections for Claude Code

The repository's `.mcp.json` lets Claude Code read these services.
The first time, run `/mcp`, choose the connection, choose Authenticate, and allow only what this table says.
`clerk` and `sentry` act as the person who signed in.

| Connection   | What it shows                                  | What to allow                                                                                               |
| ------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `clerk`      | TrainWise's Clerk instance, its Users and logs | Only TrainWise's workspace; it can change and delete Users, so ask before it changes anything in production |
| `sentry`     | TrainWise's Sentry issues                      | Only TrainWise's organization; it can resolve and assign issues, so ask before it changes one               |
| `cloudflare` | Production's logs                              | Only the account TrainWise deploys to, with read access only                                                |
| `grafana`    | The logs, traces and alerts in Grafana         | Nothing to sign in to: it only reads, with a token it takes from 1Password at each start                    |

Step 8e of [`first_deploy.md`](first_deploy.md#8e-grafana-cloud-the-service-level-objectives-and-their-alerts) sets up the `grafana` one.

### Sessions

The app signs people in with Clerk and sends each request its Clerk session token, which the API checks against Clerk's public key, so no request waits on a call to Clerk.

The API calls Clerk only to delete the User of an Athlete who erases their account, as [erasing an account](domain/erasure/README.md) describes, and to add an address to the waitlist.
The trainwise.dev site, in [`site/`](../site/README.md), hands that address to the API's `Waitlist` entrypoint over a service binding, so the site's Worker holds no secret and `api.trainwise.dev` gains no public route.
The API asks Cloudflare Turnstile whether a person sent the form before it calls Clerk.

### Export Tokens

An Athlete may make an Export Token, so a script of their own can fetch their Export without a Clerk session, as [`athletes`](domain/contexts/athletes/README.md#export-tokens) keeps it and [`@repo/contracts`](../packages/contracts/README.md#the-export) shapes the Export.

- **It opens `GET /v1/export` and nothing else.** The session check refuses it on every other route and method before the route runs, so a route added later is closed to it too, and it can never make, renew or delete a token.
  Test: `is refused by every route but reading the Export, before the route runs`.
- **It is its User's.** The request runs in that User's transaction, as a session's would.

To fetch your own Export, keep the token in 1Password and let `op run` hand it over as `TRAINWISE_EXPORT_TOKEN`:

```bash
op run --env-file=<file naming op://...> -- pnpm --filter backend export:weeks --from <day> --to <day> --out <path>
```

It asks `https://api.trainwise.dev`, or `TRAINWISE_API_URL`, and refuses a path git would commit, so a person's training never lands in a repository; an ignored folder such as `.private/` is fine.

### Brevo

Someone joining the waitlist can also tick "Send me the season log", a separate choice, since consent to email must be its own under the GDPR.
Brevo, a newsletter service in the EU, sends the season log, which the owner writes there, and keeps the list it sends to, with a one-click unsubscribe in every email.
Cloudflare's Email Service, which the rest of TrainWise would have suggested, is for transactional email only: its FAQ answers "Can I use Email Service for marketing emails?" with no.

- **TrainWise keeps only confirmed consent.** Brevo emails a confirmation link, and an address reaches `season_log.subscribers` only once its owner follows it.
  Writing on the ask instead would keep addresses nobody confirmed, possibly typed in by someone else.
  Test: `keeps an address only once its owner confirms, keeps when they first did, and lets it go when Brevo says it unsubscribed`.
- **A failed join is reported to Sentry**, whichever of Brevo, Clerk and Turnstile failed, since the visitor sees only that it failed.
  Test: `reports to Sentry that Brevo refused, without the address, when joining fails`.
- **Erasing an account does not touch it**, since the list is tied to no account; its owner leaves from any season log email.

To confirm an address locally, post Brevo's `list_addition` event to `/webhooks/brevo`, as `tests/scenarios/season-log.integration.spec.ts` does.

### Intervals.icu

Athletes connect through OAuth, as [`providers`](domain/contexts/providers/README.md) describes.
The OAuth app of [step 5 in `first_deploy.md`](first_deploy.md#5-intervalsicu-the-oauth-app) also needs a redirect URI for running locally, where Intervals.icu ignores the port:

```text
http://127.0.0.1/providers/intervals/return
```

A phone stays connected to the fake after the backend restarts, but what the fake was sent, such as uploaded Activities, starts empty again.

### Hevy

Athletes connect through OAuth, as [Sending strength sessions to Hevy](domain/contexts/providers/README.md#sending-strength-sessions-to-hevy) describes.
Hevy accepts `http://localhost` redirect URIs for development, but sends webhooks only to a public address, and the scopes of an app are fixed once it is made, as [step 5b of `first_deploy.md`](first_deploy.md#5b-hevy-the-oauth-app) says.

### PostHog

The app sends product events to PostHog EU Cloud, as [`mobile/README.md`](../mobile/README.md#product-events-and-feature-flags) describes.
The jobs Worker does two more things there.

- **Deleting a person** with every event the app sent, when an account is erased.
- **Sending `week_closed`**, whether a Week that ended was [kept](domain/contexts/planning/README.md#kept-weeks), because an Athlete can follow the plan for weeks through their watch and never open the app.
  It carries only `kept`, true or false, never the numbers behind it.

The server sends nothing about an Athlete until they allowed TrainWise to learn how they use the app, and never anything about a Synthetic Athlete, as [Tracking choice](domain/contexts/athletes/README.md#tracking-choice) describes.
A deploy without PostHog's values fails, rather than erase accounts that leave a person behind.

`POSTHOG_PERSONAL_API_KEY` is a personal API key scoped to the TrainWise project alone, with `person:write` for the jobs Worker and `feature_flag:write` for the deploy.

#### The app's feature flags

Each deploy to `prod` makes every flag in `FLAGS`, in [`@repo/contracts`](../packages/contracts/README.md), so nobody makes one by hand.

- **A new flag** is off for everyone until the owner turns it on in PostHog.
- **An existing flag is never changed**, since its rollout and conditions are the owner's.
- **A flag removed from the list, or given another key, stays in PostHog**, since builds already on phones may still read it and would find it off.
  The owner deletes it by hand once no installed build reads it.

### The Coach

How the Coach answers, its tools and its Spend Cap are in [`coaching`](domain/contexts/coaching/README.md).
Nothing reaches Claude until the Athlete turns the Coach on, as [Coach consent](domain/contexts/coaching/README.md#coach-consent) describes.

It reaches Claude through Cloudflare AI Gateway, with logging and caching off, so no prompt or answer is kept outside TrainWise's database.
The gateway holds the Anthropic key itself, which Cloudflare calls Bring Your Own Key, so no Worker ever holds it.
The Spend Cap and the Conversations stay in TrainWise's code, so moving off the gateway changes only its address.

The key is added to the gateway by hand, as [step 12 of `first_deploy.md`](first_deploy.md#12-cloudflare-the-anthropic-key-on-the-gateway) describes; without it every message ends `failed`.

With `CLAUDE=real`, every message spends.
To rehearse a change to the Coach for free, run `pnpm --filter backend coach:eval`, as [Scoring the Coach](domain/contexts/coaching/README.md#scoring-the-coach) describes.

## Contexts

The backend is split into bounded contexts: areas that each own a part of TrainWise, its rules and its tables, so a change to how Workouts are planned cannot quietly break how Activities are recorded.
There are seven, each with a README of its own: [`athletes`](domain/contexts/athletes/README.md), [`coaching`](domain/contexts/coaching/README.md), [`planning`](domain/contexts/planning/README.md), [`training`](domain/contexts/training/README.md), [`wellness`](domain/contexts/wellness/README.md), [`providers`](domain/contexts/providers/README.md) and [`sync`](domain/contexts/sync/README.md).

A context has up to four layers:

- `domain`, its ideas and rules, in plain TypeScript with no I/O, so they can be tested without a database.
- `app`, what the context does, written against ports: interfaces it declares for what it needs from outside.
- `adapters`, which implement those ports, such as with Postgres, and declare the context's tables.
- `queries`, reads that other contexts and the Workers may run.

A Worker or another context reaches a context only through its `index.ts`.
A change the Athlete makes in the app arrives as a Command, which `sync` hands to the context that owns it; [Adding a Command](domain/contexts/sync/README.md#adding-a-command) lists what a new one touches.

Each context keeps its tables in its own Postgres schema, named after it, and only its adapters touch it.
A row that refers to another context's record keeps its ID, without a foreign key, so each context's tables can change without migrating another's.

Three parts sit outside the contexts: the [Training Engine](domain/engine/README.md), a pure library that builds a Season Plan the same way from the same inputs, [erasing an account](domain/erasure/README.md), which reaches into every context, and [the audit log](domain/console/README.md), the record of what operators did in the support console.

## Keeping each athlete's data their own

One athlete must never see another's data, even when a query has a bug.
Three walls stand between them, and each holds on its own.

1. **Sessions.** Everything under `/v1` knows which User is asking.
2. **Repositories bound to one athlete.** A repository is made for the User or Athlete of the request, and no method takes a user's ID, so code cannot ask for someone else.
3. **Row-level security**, Postgres's own filter, behind the code.

### Row-level security

Every table has row-level security switched on, forced, and policies: rules Postgres adds to every query on the table, which keep only the signed-in athlete's rows.
A query that forgets to filter still gets only those rows, and a record another athlete owns is answered "not found", the same as one that does not exist.

- **The login.** The API connects as `trainwise_worker`, which owns no table, cannot bypass row-level security and is a member of `trainwise_api`, the role the grants and policies name.
  For the season log it takes `trainwise_season_log` instead, only for that transaction.
  Only migrations run as the owner, which bypasses the policies.
- **One transaction per request.** Its first statement names the signed-in User in a setting that ends with the transaction, so a query outside one sees no User and no rows.
- **The database works out the Athlete.** A policy asks `athletes.current_athlete_id()`, which derives the Athlete from that User, so it never trusts an Athlete ID the code chose.
  Only two tables are matched on the User itself: `athletes.athletes`, where the Athlete is found, and `athletes.erased_users`, which names Users just erased.
- **Least privilege.** Each table gets only the privileges the code uses, and a policy per command.
  An Athlete is added and read but never changed, so no request can move its Athlete to another User.
- **No rule or trigger on an app table.** Either runs as the table's owner, past every grant and policy.

Integration specs prove this with queries that deliberately forget to filter.
`domain/db/roles.integration.spec.ts` and `domain/contexts/athletes/row-level-security.integration.spec.ts` also read Postgres's catalogue as the owner, so a table, grant, policy, role, view, rule, trigger or function outside this pattern fails a test even where no test reads it.

### The pattern a new context copies

A table with athlete data carries `athlete_id` and gets, in its context's access migration:

```sql
GRANT USAGE ON SCHEMA planning TO trainwise_api;
GRANT SELECT, INSERT ON planning.workouts TO trainwise_api;  -- only what the code does
CREATE POLICY workouts_select ON planning.workouts FOR SELECT TO trainwise_api
  USING (athlete_id = (SELECT athletes.current_athlete_id()));
CREATE POLICY workouts_insert ON planning.workouts FOR INSERT TO trainwise_api
  WITH CHECK (athlete_id = (SELECT athletes.current_athlete_id()));
ALTER TABLE planning.workouts FORCE ROW LEVEL SECURITY;
```

Calling that function is the one way a context leans on another's database objects: the function, not the table, so `athletes` can change how it stores Users.
The `SELECT` around it makes Postgres call it once per query rather than once per row.
A table read across athletes also gets the policy under [Looking across athletes](#looking-across-athletes), and every table joins its context's eraser, as [erasing an account](domain/erasure/README.md) shows.

### Roles and Neon

One login, the owner, runs every migration: the login that creates a role administers it, so a second login running them fails with "permission denied to grant role".
A deploy gives each Worker's login a password it generated, after the migrations, and only then points the Worker's Hyperdrive at that login rather than the owner.

- **The password is sent in plaintext**, since Neon refuses a hashed one.
  The statement may stay in `pg_stat_statements`, which only the owner can read, and the owner can reset the password anyway.
- **Every role is made in SQL, never through Neon's API**, which would let it bypass row-level security, as the comment on `SetWorkerPassword` in `alchemy.run.ts` explains.

### Looking across athletes

Synthetic Athletes may live in production, for demos, so anything that looks across athletes, such as a nightly pass over everyone's Activities, must leave them out, or made-up training would be counted as real.
The database does it, not each query: such a query runs as `trainwise_jobs`, a role that holds only `SELECT`, and each of its policies keeps only real Athletes' rows.
Test: `is a table it may only read, with row-level security, forced, and every policy leaving Synthetic Athletes out`.

```sql
GRANT SELECT ON training.activities TO trainwise_jobs;
CREATE POLICY activities_across ON training.activities FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
```

Where a job needs only to find who to act for, the role is granted single columns, such as an Athlete's time zone or the date of a Goal Event, never what the record says.

### The console, one Athlete at a time

The support console must not become the one place that walks around these walls, so it reads through them too, under a login of its own, `trainwise_console`.
The console's Worker holds no database login: it checks who the operator is, then asks the console API, `workers/console`, which has no address and answers only over a service binding.

- **One Athlete per transaction.** `lookAt` names the Athlete being looked at in a setting that ends with the transaction, and every policy for `trainwise_console` on an Athlete's data keeps only that Athlete's rows.
  A query that forgets to filter gets that one Athlete, and one in a transaction that named no one gets nothing.
- **It trusts the name it is given.** Everywhere else a policy works out the Athlete from the signed-in User; an operator has none, and naming someone else's Athlete is what the console is for.
  So its policies ask a function of their own, `athletes.console_athlete_id()`, which no other role may call: no athlete's request can reach a policy that believes a name.
- **It writes to one table, the [audit log](domain/console/README.md).** Every look at an Athlete adds a line there, in its own transaction, and a change goes through the domain's own Commands.
  Like any Postgres login it can still make temporary tables and large objects, which hold nothing of ours.
- **Only what the console shows today,** column by column, as `domain/db/roles.integration.spec.ts` lists; every other table is refused until a page needs it.
- **Health data has a login of its own,** `trainwise_console_health`, which reads nothing until an operator has opened one Athlete's, and then for 15 minutes or until they close it, as [the health data gate](domain/console/README.md#the-health-data-gate) describes.

Synthetic Athletes are found too, and marked as such, since the owner looks at them one at a time and nothing is counted.

A page that needs another table adds its grant and policy with the query that reads it, and its line under "the console" in `domain/db/roles.integration.spec.ts`.
It grants single columns, never the whole table:

```sql
GRANT SELECT (athlete_id, provider, status) ON providers.imports TO trainwise_console;  -- only what the console shows
CREATE POLICY imports_console ON providers.imports FOR SELECT TO trainwise_console
  USING (athlete_id = (SELECT athletes.console_athlete_id()));
```

#### Finding an Athlete

The owner searches with what an athlete's message gives: the email they wrote from, an Athlete id from a log, or a ticket number, which finds no one until tickets exist.
Each must be whole: there is no search by name or by part of an email, so the console never browses athletes.
Test: `looks no one up, so writes no line, for a name or part of an id`.

- **An email is asked of Clerk,** since TrainWise's database holds none, and only an address its owner has confirmed counts.
  Anyone can add an address they do not own without confirming it, and matching one would open the wrong person's account.
- **A fault is never "no Athlete".** Clerk not answering says so, and one confirmed address on two Users opens neither, since either would be a guess.
- **Every search that looks someone up writes one [Audit Line](domain/console/README.md)**, whether or not it finds anyone.
- **The email is kept nowhere.** No Worker logs it, and Clerk takes it only in a query string, which `redactQueryString` in [`deploy/grafana.ts`](deploy/grafana.ts) cuts from the trace of that call.
  Test: `reports Clerk refusing TrainWise, and keeps the email out of Sentry, the logs and the audit log`.

#### What the console may never read

Some things are never granted to `trainwise_console`, because they are health data, can show it, or open something:

- **Health data itself:** Readiness and the rest of `wellness`, Check-ins, Interruptions with their Restrictions, and Pain Reports.
- **What is worked out from it:** a Season Plan Version's `plan`, any `engine_input`, and a Proposal's `changes` and `reasons`, since a Workout may be eased because of an illness or a Pain Report.
- **What the body did:** heart rates and weight.
- **The athlete's own words:** Conversations, and the `name` of an Activity or a Goal Event, which may say what hurts.
- **Keys:** Export Tokens and a Connection's sealed tokens.

Test: `only reads, and only columns that hold no health data, no token and no words of the Athlete, and adds to the audit log`.

#### What still shows through

Three things the role may read say more than they seem to, and each is accepted for a reason:

- **The IDs of Versions and Proposals.** Some are made from what they came from, so an ID can give away what its columns hide.
  The role still reads them in the database, because joining a Version to its answers needs them, so its login must be guarded as if it could read health data.
  The console API answers none of them, so they never reach the console or a browser.
  Test: `gives no ID of a Proposal or a Version, which can tell what it came from`.
- **Which coming days hold a Workout.** Deliveries name the days something was sent for, so the plan's shape over the next week shows, and a gap in it may be time off.
  It is accepted because "my Workout never reached my watch" cannot be answered without the day, and a Delivery never says what the Workout is or why a day is empty.
- **Each Activity's Training Load.** The Season Plan tab shows only the Week's sum, but the role can read every one, so a quiet spell shows.
  It is accepted because the sum needs it, and it says how much an athlete trained, never why they trained less.

### Behind Hyperdrive

Hyperdrive pools by transaction: a client keeps one connection for the length of a transaction, and it is reset when it goes back, according to [Cloudflare's documentation](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/).
Since the signed-in User is set inside the request's transaction, we expect it never to reach another request on the same connection.
That is reasoning from the documentation and from the local test of the same property; nothing here has run it against Hyperdrive.
Even if a setting did leak, the login would still be held to the policies of whichever User it named.
Its caching of reads stays off, or a query that forgot to filter could be answered with what another athlete's request read.

## Knowing when something breaks

Sentry reports one error at a time, Grafana says whether TrainWise keeps its promises to athletes overall, and Better Stack notices what neither can see: an API no one can reach, or a scheduled run that never started.

### Errors and Sentry

A database error's message holds the SQL and its parameters, such as a Clerk user ID.
So a log line and an error report name an error by its class and code, never by its message, and never carry a person's data.
When a Provider's answer has a shape the code cannot read, the error names the answer and the fields that broke, such as `UnknownShape intervals.activity at icu_average_watts`, never a value from it.
Code names an error through `errorIdentity`, and `domain/platform/sentry.ts` lists the only fields a report keeps.
Test: `sends no SQL, parameters or row from a failed query`.
The app's crash reports are cut down the same way, as [the app's README](../mobile/README.md#crash-reports) describes.

An exception that escapes a Worker is recorded by Cloudflare with its message, so code catches what it can and logs it by `errorIdentity`, as the API's error handler does.

### Logs and traces in Grafana

Cloudflare keeps the Workers' logs for only a few days, so a deploy to `prod` also has it send them, with their traces, to Grafana Cloud, in the EU, where the alerts read them and a problem an athlete reports can still be followed weeks later.

Cloudflare sends what it records as it is, and removes nothing first but each URL's query string, so what leaves is decided by what is recorded:

- **From the API**, its log lines and traces, but no invocation logs, which would hold each request's headers, with the athlete's IP address.
  The first span of an API trace holds the phone's user agent and the city, timezone and country Cloudflare places the request in, which [the privacy page](../docs/getting-started/privacy.mdx) tells athletes.
- **From the jobs Worker and the console API**, their invocation logs too, since no person calls either.
  The jobs Worker's hold the Athlete's Intervals.icu ID and Hevy routine IDs, in the paths of its calls.
- **From the console's own Worker**, nothing: its URLs would name the Athlete an operator opened.

[`deploy/grafana.ts`](deploy/grafana.ts) has the settings.

### Service level objectives

An objective is a share of good events over 28 days, for something an athlete relies on and cannot check themselves.
So each event one counts is logged when it ends, the good ones as well as the bad, and Grafana divides the good by all of them.

| Objective                           | Good                                                                   | Left out                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| The app stays in step               | An Update or a batch of Commands answered below 500                    | A 401 or 429                                                                                     |
| A change is taken                   | A Command applied, or refused with a reason                            | Nothing                                                                                          |
| Activities arrive soon              | A webhook's Activity stored within 15 minutes                          | The Import, and a Connection the Athlete removed or revoked; one a webhook missed counts as late |
| The Workout is on the watch in time | A Workout on the Intervals.icu calendar before the Athlete's day began | A Connection that is gone or has no calendar access, which the Athlete must fix                  |
| The Coach answers                   | A turn the Athlete asked for, answered                                 | A turn the Spend Cap stopped                                                                     |

A Synthetic Athlete's use never counts, nor does a request outside `/v1/`, so neither the health check nor a Provider is taken for an athlete.

- **A line's name is never changed by accident.** Grafana reads a line by its exact name, so a rename silently stops its objective and starts its 28 days again.
  The names are listed once, in `OBJECTIVE_EVENTS` in `domain/platform/log.ts`.
  Test: `keep their names`.
- **Each line is checked where its path is tested end to end**, through `objectiveLine` in `tests/logs.ts`, and what Grafana would count from it through `countedBy` in `tests/objectives.ts`, on a local Loki that one machine's checkouts share.
- **The Update the app waits on every time it opens has a ceiling of statements**, `FOREGROUND_UPDATE_STATEMENTS`, since each is a round trip to Neon: a pull request that adds one raises that number in its diff.
  Test: `sends Postgres no more statements than the ceiling`.

#### The objectives in Grafana

The objectives are defined once, in [`deploy/objectives.ts`](deploy/objectives.ts), and a deploy to `prod` makes their rules, an SLO each, one dashboard named TrainWise objectives, and the whole notification policy, which emails the owner.
So an alert made by hand still reaches the owner, and a policy changed by hand is put back by the next deploy.

**Every alert is paused for now.**
The targets start at 99%, a guess, and a target guessed before any traffic either cries wolf or never fires.
So for four weeks the objectives run in shadow; then one change sets each target just under what those weeks showed and turns `ALERTS_ON` on.

Each objective then has two alerts, both by email, and each says what broke, what athletes notice and where to look first.

- **`P1`**, a fast burn: over 6 hours, the budget of bad events is spent so fast it is gone in about two days.
- **`P2`**, a slow burn: the same over 3 days, at a pace that spends it in about nine.

An alert also needs at least 3 bad events from at least 2 Athletes, since TrainWise sees so few events that one failure is a large share of a week.
Grafana's own SLO alerts cannot ask for a second Athlete, so the SLOs make no alerts and `deploy/objectives.ts` writes the rules itself.
A quiet window raises nothing; quiet hours are for Better Stack.

### Watching from outside

Better Stack, on its free plan, watches from outside, emails the owner within minutes, and shows athletes a public status page at `status.trainwise.dev`.
A deploy to `prod` makes all of it, through [`deploy/better-stack.ts`](deploy/better-stack.ts), and fails without `BETTER_STACK_API_TOKEN`.

- **Monitors** request `https://trainwise.dev/` and the docs website every 3 minutes, and `https://api.trainwise.dev/health`, which answers only once the database does, every 10 minutes.
  A 3-minute check of `/health` would keep Neon's compute, which sleeps after 5 idle minutes, awake all day.
- **Heartbeats** hear from the hourly run and the [nightly run](#the-nightly-run) only once each completed, so a run that fails or never starts goes quiet.
  The hourly one is late after 15 minutes, the nightly one after 3 hours.
  Each address is a secret, since anyone holding it could keep its heartbeat green.
- **The status page** shows the API, from its monitor; Sync, from the hourly heartbeat, since that run relays the outbox every Sync waits in; and the nightly run, from its heartbeat.
  Only these turn it red, never a Grafana alert, which is meant for the owner alone.

## Background work

Some work must happen because something changed, without holding up the request that changed it, and even if a server fails part-way, such as bringing in an Athlete's history once they connect Intervals.icu.
It must also happen once: an Activity imported twice would count its Training Load twice.
The jobs Worker does that work, from messages the API leaves in Postgres.
What each kind of message does is in the README of the context that handles it.

- **A message is written with the change it announces**, in the same transaction, so there is never one for a change that did not happen.
  It carries IDs and plain values, never a person's data, since it waits in Cloudflare's queue for up to 4 days.
- **A relay follows each commit.** The API asks the jobs Worker to relay only once its transaction committed, or it could send a message whose change still rolls back.
  A Cron Trigger every hour relays whatever those asks missed.
  A relay every minute would do without the asks, but would keep Neon's compute awake around the clock; that is reasoning from Neon's documented scale-to-zero, not a measurement.
- **Slow work has queues of its own**, measuring Activities and the Coach preparing a Proposal, so a message an Athlete waits on never waits behind it.
- **A handler's writes happen once.** Cloudflare Queues deliver a message at least once, so the writes and the record that it was handled commit in one transaction, and a second delivery does nothing.
  That holds only for what the handler writes in that transaction: a call to another service, such as Intervals.icu, must be safe to repeat.
  Test: `reaches its handler once, even when it is delivered twice`.

### When a message keeps failing

- **A failure that passes**, such as Intervals.icu rate limiting or not answering, is retried up to 20 times, each after as long as the Provider asks, or else a wait that doubles from a minute up to an hour.
- **Any other failure**, such as a bug, is retried a second later, and set aside as dead after 4 tries.

A dead message is reported to Sentry as `MessageDeadLettered`, named by the message's type and its last failure, never by its IDs.
That report is the only alert: Sentry emails a new issue, as [step 8 of `first_deploy.md`](first_deploy.md#8-sentry) sets up.
The message stays in `outbox.messages` until someone has looked at it.
Once what broke is fixed, send it again as the database's owner, in Neon's SQL editor.
First find it, by the type and time Sentry gave:

```sql
SELECT id, type, created_at, dead_at FROM outbox.messages
WHERE dead_at IS NOT NULL ORDER BY dead_at DESC;
```

Then clear that one message, which must answer with one row:

```sql
UPDATE outbox.messages SET relayed_at = NULL, dead_at = NULL
WHERE id = '<its id>' AND dead_at IS NOT NULL
RETURNING id, type;
```

The next relay sends it: at the top of the hour, or sooner when any Athlete's request records a message.

A message relayed more than two days ago and neither handled nor dead was lost: the nightly run sends it again and reports `MessageLost`.

### The nightly run

At 03:30 UTC a Cron Trigger starts one Workflow for the night, which forgets old messages and erased Users, then records one message per real Athlete for each thing kept current, such as their Thresholds, their Workouts on the watch and their Forecasts.
One each means a failure for one Athlete is retried on its own.
The work for a Provider leaves out an Athlete whose Connection is [lost](domain/contexts/providers/README.md#a-lost-connection); [matching](domain/contexts/training/README.md#matching-activities-to-workouts) does not, since a Workout can be missed without a Connection.

Matching and Forecasts are also asked for by the hourly run, once an Athlete's day reaches 04:00 in their own time zone, so yesterday's Workout is marked missed early in their morning, after most late watch syncs.

### The jobs Worker's login and roles

The jobs Worker has a login and a Hyperdrive of its own, so it never shares a pool or a password with the API.
The login is granted each role without inheriting it, and each transaction takes the one role it needs.
So a transaction never holds two roles' privileges at once, and a job that forgets a filter cannot mix one Athlete's rows with everyone's.

| Role                | What it may do                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| `trainwise_relay`   | Move messages in the outbox, which holds IDs and not training; it reads no other schema             |
| `trainwise_jobs`    | Read across real Athletes                                                                           |
| `trainwise_api`     | Act for one Athlete, under exactly the policies a request from them is held to                      |
| `trainwise_mirror`  | Write an Athlete's Thresholds and Zones, which no other role may, since TrainWise only mirrors them |
| `trainwise_erasure` | Delete every row of one Athlete, take them out of the audit log, and remember their User for a day  |

A job first finds the Athlete's User as `trainwise_jobs`, which never sees a Synthetic Athlete, then opens that Athlete's transaction, so a job cannot act for a Synthetic Athlete at all.
A new role, grant or membership needs its guard in `domain/db/roles.integration.spec.ts`, which fails until it has one.

## Changing the database

1. Change the context's tables, with row-level security enabled on each.
2. `pnpm --filter backend db:generate` writes the SQL, as a folder per migration, the only layout the deploy reads.
3. For a new schema or table, `pnpm --filter backend exec drizzle-kit generate --custom --name <name>_access` makes an empty migration; write its grants, policies and `FORCE` there, as [the pattern](#the-pattern-a-new-context-copies) shows, since drizzle-kit writes none of them.
4. Read the SQL, and commit it with the schema.

A deploy refuses a migration that sorts before one the database already holds, so a new migration must sort after the newest on `master`, which CI checks on every pull request.
If `master` gained a later one while your branch was open, rename yours to a later timestamp, keeping their order.

`pnpm env:start backend` applies it locally, and a deploy applies it to Neon before the Workers are updated.

A migration must work with the code that is live when it runs, because the old Workers keep serving until the new ones go live, and phones keep old app versions for weeks.
So a change that would break old code comes in steps, each its own deploy: expand, then move, then contract.
To rename a column, add the new one and write both; then read the new one; then, once no live code or app version uses the old one, drop it.
No migration is ever run backwards.

## Deploying

A person deploys by starting the Deploy workflow from `master`: on GitHub, Actions, Deploy, Run workflow.
Nothing deploys on its own, since a deploy costs money and changes what athletes use.
[`first_deploy.md`](first_deploy.md) sets up a new account, step by step.

The workflow migrates the database, updates the Workers, the trainwise.dev [home page](../site/README.md) and the [support console](../console/README.md), and waits for `https://api.trainwise.dev/health` to answer.

- **Drift.** A deploy first puts back anything changed by hand since the last one, in Cloudflare, Neon, Grafana's notification policy or Better Stack, to the last deploy's config, not the new one.
  When a hand change has to stay, such as the Secrets Store that adding the Coach's Anthropic key attaches to its gateway, change the config to match and deploy once with Repair drift turned off.
- **Approval.** The workflow runs in a GitHub Environment named `production`, which only `master` may deploy to and which has no required reviewers, so starting the workflow is the approval.
- **Secrets.** The Environment's values never reach the install, so no dependency's install script can read them.
- **The state passphrase.** Alchemy's record of what is deployed holds secrets, encrypted with `ALCHEMY_STATE_PASSPHRASE`.
  With it lost, or another in its place, every deploy stops at "Could not open the encrypted secrets", while the live Workers keep working.
  The record holds `provider-token-key`, which seals Athletes' Intervals.icu and Hevy tokens and exists nowhere else it can be read, so a new record makes a new one, and every Athlete must connect both again.
- **The Neon patch.** `@alchemy.run/neon` returns the owner's connection strings as plain text, so the record would hold the owner's password unencrypted, and the owner signs in past row-level security.
  A pnpm patch marks both as secrets, and pnpm fails the install when it no longer applies: drop it once Alchemy marks them itself, or move it to the new version.
- **Going back** means reverting on `master` and deploying again.
  A revert keeps any migration that has already run, which is safe because the database only changes in ways the live code survives.
  For data a deploy has damaged, [restoring the database](#restoring-the-database) is the last resort.
- **At launch**, switch the production Clerk instance to waitlist mode by hand, in Clerk's dashboard, so the app accepts only invited people.

`pnpm cloud:plan`, from `backend/`, shows what a deploy would change without changing anything.
It needs every value the Deploy step of `.github/workflows/deploy.yml` names:

1. Copy `backend/.envrc.example` to `backend/.envrc`, which git ignores, and fill in `CLOUDFLARE_SECRETS_STORE_ID`, which 1Password does not hold.
2. Run `direnv allow`, and keep the 1Password CLI signed in.
3. Sign Alchemy in once, with `pnpm exec alchemy profile edit --add Cloudflare` and `--add Neon`.

### Replacing a key

1. Make the new key at its service, as its step in [`first_deploy.md`](first_deploy.md) says, and leave the old one working if the service allows two.
2. Update it in 1Password, with the command that step gives for keeping it.
3. Run its line from [step 9](first_deploy.md#9-github-fill-in-the-production-environment), which hands it to GitHub.
4. Deploy, then delete the old key at its service.

Three keys do not work this way.
A new `ALCHEMY_STATE_PASSPHRASE` cannot open the record the old one encrypted, so never replace it like this.
Alchemy makes `provider-token-key` itself, and replacing it makes every Athlete connect Intervals.icu and Hevy again.
The Anthropic key is replaced on the gateway, as [step 12](first_deploy.md#12-cloudflare-the-anthropic-key-on-the-gateway) says, with no deploy.

### Restoring the database

Neon can put the whole database back to an earlier moment, as far back as [its history window](https://neon.com/docs/introduction/branch-restore) reaches.
Everything saved since is lost, for every Athlete.

1. Revert what did the damage on `master` and deploy, so it does not happen again.
2. In Neon's console, on the branch's Backup & Restore page, restore it from its own history to just before the damage.
   The connection strings stay the same, and Neon keeps the state from before the restore as a branch with `_old_` in its name.
3. If a migration ran after that moment, the database lacks it, and a deploy does not notice, since it compares the files with its own record.
   Merge a new migration and deploy: that applies every one the database lacks.
4. In Clerk's dashboard, under Webhooks, open the endpoint for `/webhooks/clerk`, and replay each `user.deleted` message sent since that moment, choosing the one that resends only that message.
   Each asks for [the erasure](domain/erasure/README.md#a-user-deleted-at-clerk) again.
5. Delete the `_old_` branch once nothing more is needed from it.

### Checking the Coach after a deploy

The tests use the fake Claude, so a few things are seen only against production.

- **9 December 2026**, one conversation of three messages: the gateway passes each call to Claude Opus 5.5 with the stored key, the Coach answers in 7 to 11 seconds, and later messages of a Conversation read the prompt cache.
- **14 December 2026**, a real run of the Coach eval, `coach:eval --real`: when the Coach raises its effort from low to high while drafting a Proposal, the next call still read 4,995 tokens from the cache, about the size of the instructions and tools.
  We read that as the instructions and tools surviving the change; the run shows token counts, not which blocks they came from.

The gateway logs nothing for a call that succeeds, so cache use is read in the Claude Console.
Clerk's Backend API makes sessions only on a development instance, so a scripted sign-in on production redeems a sign-in ticket through the Frontend API instead.

## Edge rules and budgets

A public address is scanned by bots within hours of going live, and one account in a loop could run up costs for everyone.
So Cloudflare's edge turns most of that away, and the Worker gives each signed-in athlete a budget for what costs money.

### At the edge

The deploy owns the whole custom rules, rate limiting and response header transform phases of the `trainwise.dev` zone, which stays on Cloudflare's Free plan.
Every deploy replaces each phase, so a rule added in the dashboard is wiped, and a rule for any other hostname in the zone must be added in `alchemy.run.ts`.

- **An allowlist of paths.** Every path the API does not serve is blocked, such as `/.env`, so a new scanner needs no new rule.
  A new path outside `/v1/` is added to `workers/api/src/edge.ts` in the same change.
  Test: `lets through every route the API registers`.
- **A rate limit by IP** on the paths that need no sign-in, and on the site's waitlist form.
  The Free plan allows one such rule for the whole zone, matched on the path only, so the two share it.
  The webhooks are left out, since Intervals.icu may send many events from one address, and the API refuses one without its secret or signature before it reaches the database.
- **Nothing challenges a request or filters by country**, Bot Fight Mode included, which is off: the app and Intervals.icu cannot solve a challenge, and athletes travel abroad for races.

### Budgets in the Worker

Each costly operation has a budget per signed-in athlete, under [Limits](#limits).

A budget is a guard against runaway use, not an exact quota: Cloudflare counts it per location and only roughly, and if its limiter fails, the request goes through.
Past one, the answer is a 429; only a Draft is refused on its own, as the Command it is, so the rest of its batch is still handled.

### Limits

The numbers an athlete can run into, each a default and changed only together with its constant.
The budgets are in `workers/api/wrangler.json`, and the reasons for them beside their use in `workers/api/src`.

| What                                               | A minute | Held by                |
| -------------------------------------------------- | -------- | ---------------------- |
| Updates                                            | 60       | `UPDATES_LIMIT`        |
| Batches of Commands, up to 50 each                 | 60       | `COMMANDS_LIMIT`       |
| Connecting or disconnecting, erasing an account    | 10       | `INTERVALS_LIMIT`      |
| Coach messages that call the model                 | 10       | `COACH_LIMIT`          |
| Every Coach request, waiting on an answer included | 60       | `COACH_REQUESTS_LIMIT` |
| Drafts of a Season Plan                            | 3        | `DRAFTS_LIMIT`         |
| What-ifs                                           | 20       | `SCENARIOS_LIMIT`      |
| Exports and Export Token changes                   | 10       | `EXPORTS_LIMIT`        |

Without a session, one address gets 10 requests in 10 seconds, then nothing for 10 seconds, in `alchemy.run.ts`.

## Testing

Unit tests, `*.spec.ts`, run in plain Node with no Docker, so `pnpm --filter backend tests` runs every one in seconds.
Integration tests, `*.integration.spec.ts`, start a real Postgres, and Loki, in Docker and the Workers in Miniflare, Cloudflare's local runtime, through [dev-env](https://github.com/eriktisme/dev-env#readme), and drive them as the app would.
They take seconds each, so they are kept for what only the real thing can prove.
Each night the Seasons workflow fast-forwards every Synthetic Athlete's season over ten seeds and every policy, more than a pull request should wait for, as [Checking a season](domain/simulation/README.md#checking-a-season) describes.

### What becomes an integration test

Only what needs real Postgres or the Worker runtime:

- Keeping each athlete's data apart: row-level security, the roles, and a check that every table has a policy.
- Migrations applying to an empty database.
- Guarantees that come from Postgres, such as a retried write made harmless by a unique constraint, or two writes racing.
- Messages crossing contexts, from the outbox through the queue to the handler.
- For each HTTP endpoint or Command, one test that it works and one that it is refused.
- Webhook secret checks, end to end.

Everything else is a unit test: the Training Engine and its [golden scenarios](domain/engine/README.md#golden-scenarios), every validation branch and error case of a use case through an in-memory adapter, contract schemas, and mapping a Provider's payload from a recorded fixture.
An integration test never reaches the network, so it fails because the code is wrong and never because a service is down.

### Running and keeping them fast

Docker must be running; without it they fail rather than pass with nothing tested.

```bash
pnpm tests:integration:affected   # the specs your changes since master reach
pnpm tests:integration            # every spec
```

- **One run per checkout.** A second run in the same checkout waits for the first; a run in another worktree never waits.
- **CI** runs the affected specs on a pull request and every spec on `master`.
- **10 seconds a file.** A spec file that takes longer fails a pull request, even when every test in it passed, and one past 7 seconds passes with a warning.
  The budget, `BUDGET_MS`, covers what the spec decides, its import, hooks and tests, not starting or resetting its environment.
  When a file goes over, make it faster, split it, or move what it checks into a unit test; raising the budget only hides the cost from the next person.
  On a laptop running more than its cores carry, the overrun is printed and left to CI.
- **Wait for a signal, never a time.** A test waits for a row or the end of an Import, and stops the moment it comes.
- **Nothing retries.** A test that passes on a second try hides a fault, so a flaky test is fixed or deleted the same day.
- **The same weekday, every day.** What happens today can hang on the weekday, as a Season Plan started on a Sunday has a first Week of one day.
  So a spec that plans from today calls `onFixedWeekday`, in `tests/weekdays.ts`, and a check about weekdays runs once on each of the seven through `onEveryWeekday`.
  Cron Triggers, Workflows, the API's direct calls to the jobs Worker, the fake providers and Postgres's `now()` keep the real clock, so a spec whose result hangs on one of them keeps it too.

## Owner choices

- An integration spec over its time budget fails a pull request and only warns on `master`, because a slow runner is no fault in a change already merged (`onMaster`, `tests/scenarios/budget.ts`).
- The support console opens only on the owner's enrolled device, so anywhere else it does not seem to exist (`ownerOnEnrolledDevice`, `alchemy.run.ts`).
- No Grafana alert turns the public status page red, since those alerts are meant for the owner alone (`StatusPage`, `alchemy.run.ts`).
- The deploy owns the whole notification policy, so an alert made by hand still reaches the owner and a policy set by hand is replaced (`deploy/objectives.ts`).
