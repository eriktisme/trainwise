# Backend

The API the TrainWise app talks to, the database behind it, and the work that happens while the app is closed.

It keeps each athlete's training, builds their Season Plan, brings in what they did from Intervals.icu and Hevy, and answers as the Coach.
What TrainWise does for the athlete is in the [docs for athletes](../docs/README.md), and what each word means in [`GLOSSARY.md`](../GLOSSARY.md).
This README covers how to run, test and deploy the backend, and the decisions the code cannot explain by itself.

The API is a Hono app on Cloudflare Workers, placed in the same AWS region as the database rather than near the person who sent the request: a request makes one trip to that region, and the dozens of queries it awaits stay inside it.
Its data lives in Postgres on Neon, reached through Hyperdrive, which keeps a pool of open connections next to the database; Postgres, because a plan, its Workouts and what was done of them all refer to each other.
A second Worker, the jobs Worker, does the work that should not hold up a request or must survive a failure part-way, as [Background work](#background-work) describes.
A third, the console API, reads one athlete at a time for the owner's [support console](../console/README.md), as [The console, one Athlete at a time](#the-console-one-athlete-at-a-time) describes.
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
  api -->|deletes an erased User| clerk[Clerk]
  consoleapi -->|finds a User by email| clerk
  api -->|asks for the season log's confirmation| brevo[Brevo]
  brevo -.->|confirms, unsubscribes| api
  betterstack[Better Stack] -.->|checks every 10 minutes| api
  jobs -->|each run that completed| betterstack
  betterstack --> status[status.trainwise.dev]
```

## Running it

From the repository root:

```bash
pnpm env:start backend   # Postgres in Docker, migrated and seeded, Loki, and the Workers in Miniflare
pnpm env:info --json     # each Worker's address; never assume a port
pnpm env:stop
pnpm env:reset backend   # wipe the local data
```

The first start gives the database the [Synthetic Athletes](domain/simulation/README.md#in-the-local-environment), made-up athletes with a season of training each, so the app has something to show without anyone's real data.
Locally there is no Hyperdrive: each Worker connects straight to the environment's own Postgres, with the same restricted login it uses when deployed.
Loki runs once for the whole machine, shared by every checkout, only for the integration tests that check the [objectives' queries](#the-objectives-in-grafana); nothing writes to it otherwise.

A few routes exist only locally, for tests, such as one that records a message that does nothing.
Each Worker's own config says `production`, and only the local environment overrides it, so deploying a Worker directly never turns them on.

Nothing fires a Cron Trigger on its own locally, so ask for one by its expression on the jobs Worker's address:

```bash
curl "http://127.0.0.1:<port>/cdn-cgi/local/scheduled?cron=0+*+*+*+*"   # relay the outbox now
```

## Outside services

Every outside service is faked locally and in tests, by one extra Worker that `pnpm env:start backend` starts.
A copied `backend/.env` holding a deploy's keys therefore never sends local work to a real service, deletes a real Clerk User, or spends on the model.
To reach the real one locally, add its switch and its values to `backend/.env`, which git ignores, and restart the backend.
A test environment always uses the fakes.
Where each deployed value comes from is in [`first_deploy.md`](first_deploy.md).

| Service       | What it is for                                   | Switch            | Values                                                                              |
| ------------- | ------------------------------------------------ | ----------------- | ----------------------------------------------------------------------------------- |
| Clerk         | Sign-in, erased Users, waitlist, console search  | `CLERK=real`      | `CLERK_ISSUER`, `CLERK_JWT_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET` |
| Intervals.icu | Activities, Wellness, Thresholds, the watch      | `INTERVALS=real`  | `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET`, `INTERVALS_WEBHOOK_SECRET`        |
| Hevy          | Strength sessions                                | `HEVY=real`       | `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`                                              |
| PostHog       | One product event, and deleting an erased person | `POSTHOG=real`    | `POSTHOG_PROJECT_ID`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_KEY`             |
| Claude        | The Coach                                        | `CLAUDE=real`     | `CLAUDE_URL`, `AI_GATEWAY_TOKEN`                                                    |
| Brevo         | The season log's list, for the waitlist          | none, always fake | `BREVO_API_KEY`, `BREVO_LIST_ID`, `BREVO_DOI_TEMPLATE_ID`, `BREVO_WEBHOOK_SECRET`   |

### Sessions

The app signs people in with Clerk and sends each request its Clerk session token.
The API accepts a token only when Clerk signed it, for TrainWise's Clerk instance, and it has not expired; anything else gets a 401.
It checks the signature against Clerk's public key, so no request waits on a call to Clerk; the issuer and that key are needed locally too.

The API calls Clerk about a User only to delete the User of an Athlete who erases their account, and Clerk tells the API with a signed webhook when a User is deleted anywhere else.
Both are in [erasing an account](domain/erasure/README.md).
The API also adds an address to Clerk's waitlist for the trainwise.dev site, in [`site/`](../site/README.md), so the site's Worker holds no secret.
The site calls the API's `Waitlist` entrypoint through a service binding, which adds no public route to `api.trainwise.dev`.
The API first asks Cloudflare Turnstile whether a person sent the form, with the token the page got and the visitor's IP, and only then calls Clerk.
Locally the fake Intervals.icu's Worker answers both: its fake Turnstile takes Cloudflare's always-passing testing secret and the dummy token a testing site key makes, `POST {"times": 1}` to `/_fake/turnstile/fail` fails the next check, and `POST {"status": 503, "times": 1}` to `/_fake/clerk/waitlist/fail` fails the next join.

### Export Tokens

An Athlete may make an Export Token, so a script of their own can fetch their Export without a Clerk session, as [`athletes`](domain/contexts/athletes/README.md#export-tokens) keeps it and [`@repo/contracts`](../packages/contracts/README.md#the-export) shapes the Export.
It opens `GET /v1/export` and nothing else.

- **Refused before any route runs.** The `/v1` session middleware tells an Export Token from a Clerk session by its `tw_export.` prefix, and refuses it with 401 on every other route and method before the route's budget or handler, so no Command, Coach, Scenario or Proposal route ever sees one, and a route added later is closed to it without a change; `workers/api/src/export.spec.ts` sends one to every route `app.ts` registers.
- **Checked as its User.** On the Export, it is checked against the fingerprint its User's Athlete keeps, in that User's transaction; then the request is that User's, as a session's would be, and the Export reads, then notes when the token was last used.
- **Made with a session.** `GET`, `POST`, `POST /renew` and `DELETE` on `/v1/export-token` need a Clerk session, so a token can never make, renew or keep itself.
- **The owner's command.** `pnpm --filter backend export:weeks --from <day> --to <day> --out <path>` fetches the Export with `TRAINWISE_EXPORT_TOKEN`, from `https://api.trainwise.dev` or `TRAINWISE_API_URL`, checks it against the contract and writes it readable by its owner alone; it refuses a path git would commit, so a person's training never lands in a repository, while an ignored folder such as `.private/` is fine.
  The token stays in 1Password and reaches it through `op run`, such as `op run --env-file=<file naming op://...> -- pnpm --filter backend export:weeks ...`.

To look at TrainWise's Clerk instance, its Users and its logs, the repository's `.mcp.json` gives Claude Code a Clerk connection, `clerk`.
The first time, run `/mcp`, choose it, choose Authenticate, and select only TrainWise's workspace.
It acts as the person who signed in, with the right to change and delete Users, so ask before it changes anything in production.

### Brevo

Someone joining the waitlist can also tick "Send me the season log", a separate choice, since consent to email must be its own under the GDPR.
Brevo, a newsletter service in the EU, sends the season log and keeps the list it sends to, with a one-click unsubscribe in every email that needs no sign-in.
Cloudflare's Email Service, which the rest of TrainWise would have suggested, is for transactional email only: its FAQ answers "Can I use Email Service for marketing emails?" with no.

- **Double opt-in.** Ticking the box makes the `Waitlist` entrypoint ask Brevo to email its confirmation link, from the owner's double opt-in template; the address joins the list only once its owner follows the link, which lands on trainwise.dev's `/season-log/confirmed`.
  Failing to ask fails the join, and joining again asks again.
- **TrainWise keeps only confirmed consent.** Brevo's marketing webhook, with a bearer token, calls `/webhooks/brevo` when an address joins the list, and the API writes it to `season_log.subscribers` with when it was confirmed.
  Writing on the ask instead would keep addresses nobody confirmed, possibly typed in by someone else.
- **Unsubscribing reaches both.** The same webhook says when someone unsubscribes, marks an email as spam, hard-bounces or is deleted in Brevo, and the address leaves `season_log.subscribers` too.
- **Its own role.** The list belongs to no Athlete, so the API's login takes `trainwise_season_log` only for that transaction, a role that may add an address and remove one, and reach nothing else.
- **Erasing an account does not touch it**, since the list is tied to no account; its owner leaves from any season log email.
- **Its own subdomain.** The log sends from `marketing.trainwise.dev`, which two NS records in `alchemy.run.ts` hand to Brevo, so a complaint about marketing email never harms `trainwise.dev`, which sends the app's own email.

The owner writes and sends each season log in Brevo.
Locally the fake Intervals.icu's Worker answers as Brevo and sends no email: `GET /_fake/brevo/confirmations` shows the confirmation emails it would have sent, `POST {"status": 503, "times": 1}` to `/_fake/brevo/fail` fails the next ask, and a test confirms an address by posting Brevo's `list_addition` event to the webhook itself.

### Intervals.icu

Athletes connect through OAuth, as [`providers`](domain/contexts/providers/README.md) describes.
TrainWise is registered there as an OAuth app, which works only once Intervals.icu approves it, with one redirect URI per place the API runs:

```text
https://api.trainwise.dev/providers/intervals/return
http://127.0.0.1/providers/intervals/return   # local; Intervals.icu ignores the port on a loopback address
```

The jobs Worker gets the key that opens stored tokens, but never the client ID or secret.
Each token the fake hands out carries the account and scope it was granted, so a phone stays connected after the backend restarts, while what the fake was sent, such as uploaded Activities, starts empty again.

### Hevy

Athletes connect through OAuth, as [Sending strength sessions to Hevy](domain/contexts/providers/README.md#sending-strength-sessions-to-hevy) describes.
The OAuth app must be made by an owner with Hevy Pro; Athletes who connect need no Pro.
Its scopes are fixed when the app is made, and Hevy reviews it before anyone but its owner can connect.
Hevy accepts `http://localhost` redirect URIs for development, but sends webhooks only to a public address.

### PostHog

The app sends product events to PostHog EU Cloud, as [`mobile/README.md`](../mobile/README.md#product-events-and-feature-flags) describes.
The server does two things there, both from the jobs Worker.

- **Deleting a person** with every event the app sent, when an account is erased.
- **Sending `week_closed`**, whether a Week that ended was [kept](domain/contexts/planning/README.md#kept-weeks), because an Athlete can follow the plan for weeks through their watch and never open the app.
  It carries only `kept`, true or false, never the numbers behind it, and is tied to the Clerk user ID the app's events carry, so both join on one person.

The server sends nothing about an Athlete until they allowed TrainWise to learn how they use the app, and never anything about a Synthetic Athlete, as [Tracking choice](domain/contexts/athletes/README.md#tracking-choice) describes.
Locally the jobs Worker has no keys, so both calls are skipped.
Deployed, every value is required, so a deploy without them fails rather than erases accounts that leave a person behind.

`POSTHOG_PERSONAL_API_KEY` is a personal API key scoped to the TrainWise project alone, with `person:write` for the jobs Worker and `feature_flag:write` for the deploy.

#### The app's feature flags

Each deploy makes every feature flag the app reads, so a flag exists in PostHog without anyone making it by hand.
The list is `FLAGS` in [`@repo/contracts`](../packages/contracts/README.md), each key with the plain name PostHog shows beside it, and `deploy/posthog-feature-flag.ts` is the small Alchemy resource that makes each one through PostHog's API.

- **A new flag** is made active with a rollout of 0%, so it is off for everyone until the owner turns it on in PostHog.
- **An existing flag is never changed**, since its rollout and conditions are the owner's: a later deploy only checks it is still there, and a flag already made by hand is taken over by its key.
  Its name is given only when it is made.
- **A flag removed from the list stays in PostHog**, and the deploy logs that it left it.
  Builds already on phones may still read it, and PostHog no longer answering a flag turns it off for them, so the owner deletes it by hand once no installed build reads it.
  A changed key is a new flag beside the old one, which stays the same way.
- **Only the `prod` stage** makes them, since every stage would share the one PostHog project.
  Locally nothing runs Alchemy, so nothing is made.

### The Coach

The Coach answers an Athlete's questions about their plan and drafts Proposals when they ask for a change.
How it answers, its tools and its Spend Cap are in [`coaching`](domain/contexts/coaching/README.md), and nothing reaches Claude until the Athlete turns the Coach on, as [Coach consent](domain/contexts/coaching/README.md#coach-consent) describes.

It reaches Claude through Cloudflare AI Gateway, as a thin pass-through with logging and caching off, so no prompt or answer is kept outside TrainWise's database.
The gateway holds the Anthropic key itself, which Cloudflare calls Bring Your Own Key, so no Worker ever holds it.
The Spend Cap and the stored Conversations stay in TrainWise's code, so moving off the gateway changes only its address.
A Proposal the Coach prepares on its own, which nobody waits on, goes through the gateway to the Message Batches API instead, at half the price, as [When the Coach acts on its own](domain/contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes; every question an Athlete asks stays a live call.

Two steps are done by hand, as [`first_deploy.md`](first_deploy.md) describes: adding the Anthropic key to the gateway, and turning off its Unified Billing for third-party providers, which Alchemy cannot do yet.
Without that setting, a gateway with no key bills Cloudflare's own credits, and with none bought every call ends `402 payment_defaulted`.

CI's real run of the Coach eval reaches Anthropic directly, not through the gateway, with a key of its own from a Console workspace with a monthly spend limit: a gateway token works on every gateway in the account, so a leaked one could spend production's key, while a leaked eval key spends at most its workspace's limit.

Locally the fake Claude follows a script in the message, so a test can call each tool and read what it returned, and nothing spends; with `CLAUDE=real`, every message spends.
A change to what the Coach is given, such as its instructions, tools or model, is rehearsed for free with `pnpm --filter backend coach:eval`, and CI scores it against the real Claude before it merges, grading the same answers again when only a check changed, as [Scoring the Coach](domain/contexts/coaching/README.md#scoring-the-coach) describes.

## Contexts

The backend is split into bounded contexts: areas that each own a part of TrainWise, its rules and its tables, so a change to how Workouts are planned cannot quietly break how Activities are recorded.
There are seven, each with a README of its own: [`athletes`](domain/contexts/athletes/README.md), [`coaching`](domain/contexts/coaching/README.md), [`planning`](domain/contexts/planning/README.md), [`training`](domain/contexts/training/README.md), [`wellness`](domain/contexts/wellness/README.md), [`providers`](domain/contexts/providers/README.md) and [`sync`](domain/contexts/sync/README.md).

A context has four layers:

- `domain`, its ideas and rules, in plain TypeScript with no I/O, so they can be tested without a database.
- `app`, what the context does, written against ports: interfaces it declares for what it needs from outside.
- `adapters`, which implement those ports, such as with Postgres, and declare the context's tables.
- `queries`, reads that other contexts and the Workers may run.

A Worker or another context reaches a context only through its `index.ts`.
A change the Athlete makes in the app arrives as a Command, which `sync` hands to the context that owns it; [Adding a Command](domain/contexts/sync/README.md#adding-a-command) lists what a new one touches.

Three parts sit outside the contexts: the [Training Engine](domain/engine/README.md), a pure library that builds a Season Plan the same way from the same inputs, [erasing an account](domain/erasure/README.md), which reaches into every context, and [the audit log](domain/console/README.md), the record of what operators did in the support console.

### Schemas

Each context keeps its tables in its own Postgres schema, named after it, and only its adapters touch it.
A row that refers to another context's record keeps its ID, without a foreign key, so each context's tables can change without migrating another's.

## Keeping each athlete's data their own

One athlete must never see another's data, even when a query has a bug.
Three walls stand between them, and each holds on its own.

1. **Sessions.** Everything under `/v1` knows which User is asking.
2. **Repositories bound to one athlete.** A repository is made for the User or Athlete of the request, and no method takes a user's ID, so code cannot ask for someone else.
3. **Row-level security**, Postgres's own filter, behind the code.

### Row-level security

Every table has row-level security switched on, forced, and policies: rules Postgres adds to every query on the table, which keep only the signed-in athlete's rows.
A query that forgets to filter by athlete still gets only those rows, and a record another athlete owns is answered "not found", the same as one that does not exist.

- **The login.** The API connects as `trainwise_worker`, which owns no table, cannot bypass row-level security and is a member of `trainwise_api`, the role the grants and policies name.
  Only migrations run as the owner, which bypasses the policies.
- **One transaction per request.** Its first statement names the signed-in User in a setting that ends with the transaction, so a query outside one sees no User and no rows.
- **The database works out the Athlete.** A policy asks `athletes.current_athlete_id()`, which derives the Athlete from that User, so it never trusts an Athlete ID the code chose.
- **Least privilege.** Each table gets only the privileges the code uses, and a policy per command.
  An Athlete is added and read but never changed, so no request can move its Athlete to another User.

Integration specs prove this with queries that deliberately forget to filter.
They also read Postgres's catalogue as the owner, so a table, grant, policy, role, view, rule, trigger or function outside this pattern fails a test even where no test reads it.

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
A deploy generates a password for each Worker's login, `trainwise_worker`, `trainwise_jobs_worker` and `trainwise_console`, sets it as the owner after the migrations, and only then points that Worker's Hyperdrive at its login rather than the owner.

- **The password is sent in plaintext.** Neon refuses a hashed one, because its control plane keeps every role's password.
  The statement may stay in `pg_stat_statements`, which only the owner can read, and the owner can reset the password anyway.
- **The role is made in SQL, not through Neon's API.** Every role Neon's API makes is a member of `neon_superuser`, and a member can `SET ROLE neon_superuser`, which bypasses row-level security.

### Looking across athletes

Synthetic Athletes may live in production, for demos, so anything that looks across athletes, such as a nightly pass over everyone's Activities, must leave them out, or made-up training would be counted as real.
The database does it, not each query: such a query runs as `trainwise_jobs`, a role that holds only `SELECT`, and each of its policies keeps only real Athletes' rows.

```sql
GRANT SELECT ON training.activities TO trainwise_jobs;
CREATE POLICY activities_across ON training.activities FOR SELECT TO trainwise_jobs
  USING (athlete_id IN (SELECT athletes.real_athlete_ids()));
```

Where a job needs only to find who to act for, the role is granted single columns, such as an Athlete's time zone or the date of a Goal Event, never what the record says.

### The console, one Athlete at a time

The support console must not become the one place that walks around these walls, so it reads through them too, under a login of its own, `trainwise_console`.
The console's Worker holds no database login: it checks who the operator is, then asks the console API, `workers/console`, which has no address and answers only over a service binding.

- **One Athlete per transaction.** `lookAt` names the Athlete being looked at in a setting that ends with the transaction, and every policy for `trainwise_console` keeps only that Athlete's rows.
  A query that forgets to filter gets that one Athlete, and one in a transaction that named no one gets nothing.
- **It trusts the name it is given.** Everywhere else a policy works out the Athlete from the signed-in User; an operator has none, and naming someone else's Athlete is what the console is for.
  So its policies ask a function of their own, `athletes.console_athlete_id()`, which no other role may call: no athlete's request can reach a policy that believes a name.
- **It writes to one table, the [audit log](domain/console/README.md).** Every look at an Athlete adds a line there, in its own transaction; on our other tables the role holds `SELECT` at most, and it can take no other role.
  Like any Postgres login it can still make temporary tables and large objects, which hold nothing of ours.
  A change goes through the domain's own Commands.
- **Only what the console shows today.** That is the Athlete's own row in `athletes.athletes`: their ID, their User, when they signed up and whether they are synthetic.
  For [the checks](domain/console/README.md#the-checks) it also reads whether they turned the Coach on, what each turn cost and when, which Providers they connected and when one was lost, how the Import and each Delivery stand, and when each Season Plan Version was drafted, accepted or declined.
  Never a word of a Conversation, a token, what was sent, or a plan and the input it was made from, which holds Interruptions and Restrictions.
  Beside it, the audit log lists what every operator did.
  Beyond what the checks read, the Activities and Delivery tab reads an Activity's day, Sport, duration, Provider and when it was stored, what it matched without how it compared, and which Deliveries are Goal Events.
  The Season Plan tab reads the Athlete's time zone, each Activity's Training Load, which engine made each Version and from which one, when each Proposal was drafted and how it was answered, and each Goal Event without its name.
  Every other table is refused until a page needs it.
- **A name never outlives its look.** Each transaction sets both of the settings that can name someone, blank when it names no one, so a name left on a pooled connection is never read.
- **An erasure is waited for.** `lookAt` shares the User's lock with every other transaction for them, then checks that the Athlete is still there, so nothing it writes can name an Athlete already erased.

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

- **An email is asked of Clerk,** since TrainWise's database holds none, and only an address its owner has confirmed counts, primary or secondary, in any case.
  Anyone can add an address they do not own without confirming it, and matching one would open the wrong person's account.
- **Clerk not answering is its own outcome,** never "no Athlete", and Clerk refusing the key is also reported to Sentry.
  So is one confirmed address on two Users at Clerk, a fault that opens neither, since either would be a guess.
- **Every search that looks someone up writes one line,** an [Audit Line](domain/console/README.md), in the transaction that reads the Athlete, or with no Athlete when it found no one, Clerk did not answer or two Users share the address.
  Text that is none of the three, such as a name, looks no one up and is not sent to Clerk, so it writes no line, and the console asks for the whole email, id or number.
- **The email is kept nowhere.** It reaches the console in the body of a form and the console API as an argument, which neither Worker's logs record.
  Clerk takes it only in a query string, which `redactQueryString` in [`deploy/grafana.ts`](deploy/grafana.ts) cuts from the trace of that call.

Locally the fake Clerk knows no emails until it is given one: `POST {"id": "user_synthetic_novice", "email": "novice@example.com", "verified": true}` to `/_fake/clerk/users` on the fake Intervals.icu's address, and `POST {"status": 503}` to `/_fake/clerk/users/fail` fails the next search.

#### What the console may never read

Some things are never granted, because they are health data, can show it, or open something:

- **Health data itself:** Readiness and the rest of `wellness`, Check-ins, Interruptions with their Restrictions, and Pain Reports.
- **What is worked out from it:** a Season Plan Version's `plan`, any `engine_input`, and a Proposal's `changes` and `reasons`, since a Workout may be eased because of an illness or a Pain Report.
- **What the body did:** heart rates and weight.
- **The athlete's own words:** Conversations, and the `name` of an Activity or a Goal Event, which may say what hurts.
- **Keys:** Export Tokens and a Connection's sealed tokens.

#### What still shows through

Three things the role may read say more than they seem to, and each is accepted for a reason:

- **The IDs of Versions and Proposals.** Some are made from what they came from, so an ID can give away what its columns hide.
  The role still reads them in the database, because joining a Version to its answers needs them, so its login must be guarded as if it could read health data.
  The console API answers none of them, so they never reach the console or a browser, which `domain/console/plan.integration.spec.ts` checks.
- **Which coming days hold a Workout.** Deliveries name the days something was sent for, so the plan's shape over the next week shows, and a gap in it may be time off.
  It is accepted because "my Workout never reached my watch" cannot be answered without the day, and a Delivery never says what the Workout is or why a day is empty.
- **Each Activity's Training Load.** The Season Plan tab shows only the Week's sum, but the role can read every one, so a quiet spell shows.
  It is accepted because the sum needs it, and it says how much an athlete trained, never why they trained less.

### Behind Hyperdrive

Hyperdrive pools by transaction: a client keeps one connection for the length of a transaction, and it is reset when it goes back, according to [Cloudflare's documentation](https://developers.cloudflare.com/hyperdrive/concepts/connection-pooling/).
Since the signed-in User is set inside the request's transaction, we expect it never to reach another request on the same connection.
That is reasoning from the documentation and from the local test of the same property; nothing here has run it against Hyperdrive.
Even if a setting did leak, the login would still be held to the policies of whichever User it named.

Hyperdrive's caching of reads is turned off.
A cached answer is keyed by the query, not by the settings, so a query that forgot to filter could be answered for one athlete with what another's request read.

### Errors and Sentry

A database error's message holds the SQL and its parameters, such as a Clerk user ID.
So a log line and an error report name an error by its class and code, never by its message, and never carry a person's data.
Before a report leaves for Sentry it is cut down to a list of allowed fields: each error's class and code, its stack frames without local variables, the request's method and route pattern, and each breadcrumb's category, level and time.
When a Provider's answer has a shape the code cannot read, the error names the answer and the fields that broke, such as `UnknownShape intervals.activity at icu_average_watts`, never a value from it.
The app's crash reports are cut down the same way, with the same `errorIdentity` from `@repo/contracts`, as [the app's README](../mobile/README.md#crash-reports) describes.

To read TrainWise's Sentry issues, the repository's `.mcp.json` gives Claude Code a Sentry connection, `sentry`.
The first time, run `/mcp`, choose it, choose Authenticate, and allow only TrainWise's organization.
It can resolve and assign issues as the person who signed in, so ask before it changes one.

### Logs and traces in Grafana

Cloudflare keeps the Workers' logs for only a few days, so they also go to Grafana Cloud, in the EU, where the alerts and service level objectives read them, and where a problem an athlete reports can still be followed weeks later.
Cloudflare sends them itself over OpenTelemetry (OTLP), to two destinations the deploy creates in `prod`, one for logs and one for traces, so there is no Worker of our own to keep running; [`deploy/grafana.ts`](deploy/grafana.ts) has the settings and why.
Every Worker keeps its logs and traces in Cloudflare too.

Cloudflare sends what it records as it is, and cannot remove a field first, so what leaves is decided by what is recorded:

- The log lines the code writes, which name IDs and reasons, never a person's data, as above.
- Every URL without its query string, so neither an OAuth return's code nor a request's parameters leave.
- From the API, its log lines and traces, but no invocation logs, which would hold each request's headers, with the athlete's IP address; its `request answered` line, under [Service level objectives](#service-level-objectives), says what each request did instead. The first span of an API trace holds the phone's user agent and the city, timezone and country Cloudflare places the request in, which [the privacy page](../docs/getting-started/privacy.mdx) tells athletes.
- From the jobs Worker, its invocation logs and traces, since no person calls it: what woke it, its timings, and the paths of its calls to Intervals.icu, Hevy and PostHog, which name the Athlete's ID there.
- From the console API, the same, since only the console's Worker calls it, and that call carries no request of the operator's; a call that fails is logged by `errorIdentity`, and the console learns only that it failed.
- From the console's own Worker, nothing: its log lines stay in Cloudflare, with no invocation logs or traces, whose URLs would name the Athlete an operator opened.

An exception that escapes a Worker is recorded with its message, so code catches what it can and logs it by `errorIdentity`, as the API's error handler does.

To read these logs, traces and alerts, the repository's `.mcp.json` gives Claude Code a Grafana connection, `grafana`, which only reads.
It runs `mcp-grafana` through `op run`, with a Viewer service account's token read from 1Password each time it starts; [`first_deploy.md`](first_deploy.md#8e-grafana-cloud-the-service-level-objectives-and-their-alerts), step 8e, says how to set it up.

### Service level objectives

Sentry reports one error at a time, but not whether TrainWise keeps its promises to athletes overall, such as a share of failed syncs or Workouts that quietly reach the watch too late.
So each event a service level objective counts is logged when it ends, the good ones as well as the bad, and Grafana divides the good by all of them.
Each line has the one log shape of `domain/platform/log.ts`, with IDs, reasons, outcomes and times, never a person's data.

| Line                            | Worker | Written                                                                                                    | Carries                                                                                                                              |
| ------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `request answered`              | API    | For every request under `/v1/`, refusals and faults included                                               | `route`, its pattern, `status`, `ms`, `statements`, `appVersion`, `athleteId` and `synthetic` once the request signed its Athlete in |
| `command answered`              | API    | For each Command a request answered, and the one that failed                                               | `command`, its name, `outcome`: `applied`, `refused` or `failed`, `reason` for the last two, `count`, the Commands in the request    |
| `activity synced`               | jobs   | When a webhook's `sync activity` ends, once per message, not for one a later message covers                | `outcome`, `synced` or why not, `delayMs` from the webhook's `timestamp`, kept as `happenedAt`, to the commit, `athleteId`           |
| `activities missed by webhooks` | jobs   | When the [nightly catch-up](domain/contexts/providers/README.md#noticing-silent-webhooks) found any        | `count`, each one late by definition, `athleteId`                                                                                    |
| `workout delivery ended`        | jobs   | For each Workout a run saved as `sent` or `failed`                                                         | `workoutId`, `outcome`, `reason` for a failure, `inTime`, whether it reached the calendar before its day began for the Athlete       |
| `coach answered`                | API    | Once per turn of the Coach the Athlete asked for, by the request that took it, not by one reading the turn | `outcome`: `answered`, `over cap` when the Spend Cap stopped it, `declined` or `failed`, `athleteId`, `synthetic`                    |

The health check and the webhooks are outside `/v1/`, so neither a probe nor a Provider ever counts as an athlete.
A Synthetic Athlete's requests, Commands and Coach turns carry `synthetic: true`, so an objective can leave made-up use out; it never reaches Intervals.icu, so its Activities and Workouts write no lines.
A `failed` delivery's `reason` is the Delivery's own: `no calendar access` and `not connected` are the Athlete's to fix, `unreachable` is TrainWise's or Intervals.icu's.
A `sync activity` message recorded before it carried its webhook's `happenedAt` has no `delayMs`.

An alert reads a line by its exact name, so a renamed line would silently stop its objective and start its 28 days again.
So the names are listed once, in `OBJECTIVE_EVENTS` in `domain/platform/log.ts`, every line is written through it, and `log.spec.ts` pins each name.
Each line is also checked where its path is tested end to end, through `objectiveLine` in `tests/logs.ts`, so a Worker that stops writing one fails its integration test.
`statements` counts every statement a request sent to Postgres, `begin` and `commit` included, each a round trip to Neon.
The Update the app waits on every time it opens has a ceiling, in `tests/scenarios/updates.integration.spec.ts`, so a pull request that adds a round trip to it raises that number in its diff.

#### The objectives in Grafana

Each objective starts from something an athlete relies on and cannot check themselves.
They are defined once, in [`deploy/objectives.ts`](deploy/objectives.ts), as LogQL, Loki's query language, over the lines above, and the deploy puts them in Grafana Cloud in `prod`.

| Objective                           | Good                                                            | Out of                                                                                              | Left out                                                                                                |
| ----------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| The app stays in step               | `request answered` on `/v1/updates` or `/v1/commands` below 500 | Every such request                                                                                  | A 401 or 429, a Synthetic Athlete's, and the health check, which is outside `/v1/`                      |
| A change is taken                   | `command answered` `applied` or `refused`                       | Every Command                                                                                       | A Synthetic Athlete's                                                                                   |
| Activities arrive soon              | `activity synced` `synced` with `delayMs` of 15 minutes or less | Every webhook's Sync, plus each Activity `activities missed by webhooks` counts, late by definition | The Import, which writes no line; a Connection the Athlete removed or revoked; a line with no `delayMs` |
| The Workout is on the watch in time | `workout delivery ended` `sent` with `inTime`                   | Every Delivery that ended                                                                           | `no calendar access` and `not connected`, which the Athlete must fix                                    |
| The Coach answers                   | `coach answered` `answered`                                     | Every turn the Athlete asked for                                                                    | `over cap`, the Spend Cap working, and a Synthetic Athlete's                                            |

A failed Delivery that a later run sends counts once as bad and once as good: each line is one attempt, and the failure still risked an empty watch.

What the deploy makes, through the custom Alchemy resource in [`deploy/grafana-objectives.ts`](deploy/grafana-objectives.ts), which calls Grafana's API as [`deploy/posthog-feature-flag.ts`](deploy/posthog-feature-flag.ts) does PostHog's:

- **Recording rules** that count each objective's good events and all its events every minute, from Loki into the stack's Prometheus, since Grafana's SLOs read only metrics.
  Each counts the minute that ended two minutes before, so a line Cloudflare exports late still counts, once.
- **An SLO each**, over 28 days, and **one dashboard**, TrainWise objectives, with each objective's share over 28 days and its good and bad events each hour.
- **Two alert rules each**, both email: a fast burn, the 28 days' error budget spent 14 times too fast, gone in about two days, over 6 hours, labelled `P1`; and a slow burn, 3 times too fast, over 3 days, labelled `P2`.
  TrainWise sees few events, 63 Intervals.icu webhooks in a week, so one failure can be 1.6% of a week, and a burn rate alone would email about one blip.
  So each alert also needs at least 3 bad events from at least 2 Athletes in its window; a bad event with no Athlete, such as a request that failed before it signed one in, counts as an Athlete of its own, so an outage before sign-in still alerts.
  A quiet window has no events and raises nothing; the quiet hours are for Better Stack's checks and heartbeats, under [Watching from outside](#watching-from-outside).
- **The whole notification policy**, sending every alert to one email contact point, so an alert made by hand still reaches the owner, and a policy changed by hand is put back by the next deploy with drift repair.
  The `severity` label stays on every alert, so paging `P1` can be added later without touching the rules.

Grafana's own SLO alerts can require a minimum number of failures, but not that they come from more than one Athlete, and their windows are Grafana's.
So the SLOs make no alerts of their own, and the alert rules above are written here, reading Loki directly.

The targets start at 99%, a guess, and every alert rule is paused: for four weeks the objectives run in shadow.
Then each target is set just under what those weeks showed and `ALERTS_ON` turns on, in one change, since a target guessed before any traffic either cries wolf or never fires.

Cloudflare's export puts each line the code writes in the body of a Loki log line, which the queries read with `| json`, from every stream, `{service_name=~".+"}`.
Each objective's queries are checked against real lines: the integration test of each path sends the lines its test made to a local Loki, which `dev-env` runs once for the machine, and asserts the good and bad events Grafana would count, through `countedBy` in `tests/objectives.ts`.
Every LogQL query the deploy puts in Grafana also runs on that Loki in `tests/scenarios/objective-queries.integration.spec.ts`, since a rule Loki cannot parse records nothing and reports it only in Grafana.

### Watching from outside

Grafana and Sentry see only what the Workers do and log, so an API no one can reach, or a scheduled run that never starts, looks like a quiet hour.
So Better Stack, on its free plan, watches from outside, emails the owner within minutes, and shows athletes a public status page at `status.trainwise.dev`.
The deploy makes all of it, the `status` CNAME included, only in `prod`, through the custom Alchemy resources in [`deploy/better-stack.ts`](deploy/better-stack.ts), which call Better Stack's Uptime API.
A `prod` deploy fails without `BETTER_STACK_API_TOKEN`, a secret of the production Environment alone; another stage needs no token, makes nothing in Better Stack, and its jobs Worker pings nothing.

- **Monitors** request `https://trainwise.dev/` and the docs website every 3 minutes, and `https://api.trainwise.dev/health`, which answers only once the database does, every 10 minutes.
  A 3-minute check of `/health` would keep Neon's compute, which sleeps after 5 idle minutes, awake all day.
- **Heartbeats** listen for the hourly Cron Trigger and the [nightly run](#the-nightly-run), which ping theirs only once they completed, so a run that fails or never starts goes quiet.
  The hourly one allows 15 minutes past the hour, the longest Cloudflare lets a scheduled run last; the nightly one allows 3 hours, since its steps retry on their own.
  Each address is a secret, since anyone holding it could keep its heartbeat green: the deploy hands both to the jobs Worker as secrets, and locally there are none, so nothing is pinged, except in a test, which pings the fake Better Stack.
- **The status page** has three parts: the API, from its monitor; Sync, from the hourly heartbeat, since that run relays the outbox every Sync waits in; and the nightly run, from its heartbeat.
  Only these turn it red, never a Grafana alert, which is meant for the owner alone.
  Its address is a CNAME to Better Stack, DNS only, so Better Stack can issue its certificate.

## Background work

Some work must happen because something changed, without holding up the request that changed it, and even if a server fails part-way, such as bringing in an Athlete's history once they connect Intervals.icu.
It must also happen once: an Activity imported twice would count its Training Load twice.
The jobs Worker does that work, from messages the API leaves in Postgres.
What each kind of message does is in the README of the context that handles it.

### The outbox

A message is a row written in the same transaction as the change it announces, so a message is never written for a change that did not happen.
It carries IDs and plain values, never a person's data, since it waits in Cloudflare's queue for up to 4 days.

### Relaying it to the queue

The jobs Worker sends every message not yet relayed to a queue, oldest first, and marks them relayed in the transaction that locked them.
Two relays at once skip each other's rows, and a crash after sending and before the commit sends those messages again, which [handling each message once](#handling-each-message-once) makes harmless.

A relay starts in two ways.

- **Right after a request commits**, if it recorded a message, the API asks the jobs Worker to relay, through a service binding, so the jobs Worker needs no public address.
  It asks only after the commit, so a relay never sends a message whose change could still roll back, and the request does not wait for it.
- **Every hour**, a Cron Trigger relays whatever those asks missed.
  The same run marks failed any Import that has not moved for 2 hours, and asks for the day's matching for each Athlete whose day reached 04:00 in their own time zone, so yesterday's Workout is marked missed early in their morning, after most late watch syncs.
  It also deletes at Anthropic any batch a send of the Coach's made though its answer was lost, as [Sent once](domain/contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes.

Slow work has queues of its own, because a queue hands its messages to one consumer a batch at a time: measuring Activities would otherwise make a message an Athlete waits on, such as a new run, wait behind it, and the Coach preparing a Proposal may take minutes.
A message that redrafts the Season Plan is sent with a delay, so a burst of changes settles before it drafts.

A relay every minute would bound the wait without the ask after each commit, but it would keep Neon's compute awake around the clock, where it otherwise sleeps after 5 idle minutes; that is reasoning from Neon's documented scale-to-zero, not a measurement.
So the hour's first relay usually wakes the compute, and Hyperdrive gives up after 15 seconds, which a slow wake sometimes passes; in production the slowest wake that worked took 13 seconds.
The hourly relay therefore tries once more before it fails, and the sweep of Imports and the 04:00 asks run even then, so a failed relay never costs an Athlete their morning matching.

### Handling each message once

Cloudflare Queues deliver a message at least once.
A handler's writes and the record that its message was handled commit in one transaction, so a second delivery finds the record and does nothing, and a handler that throws rolls back both.
That holds only for what the handler writes in that transaction: a call to another service, such as Intervals.icu, must be safe to repeat.

### When a message keeps failing

- **A failure that passes**, such as Intervals.icu rate limiting or not answering, is retried up to 20 times, each after as long as the Provider's `Retry-After` asks, or else a backoff that doubles from a minute up to an hour, so the tries span about a day.
- **Any other failure**, such as a bug, is retried a second later, and set aside as dead after 4 tries.

A dead message is marked in Postgres and reported to Sentry as `MessageDeadLettered`, named by the message's type and its last failure, never by its IDs.
That report is the alert: a deploy fails without `SENTRY_DSN`, and Sentry emails a new issue, as step 8 of [`first_deploy.md`](first_deploy.md) sets up.
A dead message stays in the outbox until someone has looked at it; clearing its `relayed_at` and `dead_at` sends it again.

### The nightly run

At 03:30 UTC a Cron Trigger starts a Workflow, one instance per night, named after its date, so a second trigger starts nothing, and each step is retried on its own.

- **Housekeeping.** It forgets messages handled more than 14 days ago, since a duplicate can only arrive while the queue still holds the message, which is 4 days.
  It forgets Users erased more than a day ago, as [erasing an account](domain/erasure/README.md#what-is-guaranteed) explains.
  A message relayed more than two days ago and neither handled nor dead was lost, so it is sent again and reported to Sentry as `MessageLost`.
- **One message per real Athlete**, for each thing kept current: Thresholds, the [catch-up](domain/contexts/providers/README.md#the-nightly-catch-up) of Activities, [Wellness](domain/contexts/providers/README.md#wellness), [sending Workouts](domain/contexts/providers/README.md#sending-workouts-to-the-watch), reading Hevy, [matching](domain/contexts/training/README.md#matching-activities-to-workouts) and [Forecasts](domain/contexts/planning/README.md#forecasts).
  One each means a failure for one Athlete is retried on its own, and each message's ID is made from the Athlete and the night's date, so a retried step records nothing new.

The steps that talk to a Provider leave out an Athlete whose Connection is [lost](domain/contexts/providers/README.md#a-lost-connection); matching does not, since a Workout can be missed without a Connection.

### The jobs Worker's login and roles

The jobs Worker has a login and a Hyperdrive of its own, so it never shares a pool or a password with the API.
The login holds nothing itself: it is granted each role without inheriting it, and each transaction takes the one role it needs.
So a transaction never holds two roles' privileges at once, and a job that forgets a filter cannot mix one Athlete's rows with everyone's.

| Role                | What it may do                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| `trainwise_relay`   | Move messages in the outbox, which holds IDs and not training; it reads no other schema             |
| `trainwise_jobs`    | Read across real Athletes                                                                           |
| `trainwise_api`     | Act for one Athlete, under exactly the policies a request from them is held to                      |
| `trainwise_mirror`  | Write an Athlete's Thresholds and Zones, which no other role may, since TrainWise only mirrors them |
| `trainwise_erasure` | Delete every row of one Athlete, take them out of the audit log, and remember their User for a day  |

- **Acting for an Athlete.** A job first finds the Athlete's User as `trainwise_jobs`, which never sees a Synthetic Athlete, then opens that Athlete's transaction, so a job cannot act for a Synthetic Athlete at all.
- **The API and the outbox.** The API's role may only add a waiting message for its own Athlete, and never read one back.
- **No rule or trigger on an app table.** Either runs as the table's owner, past every grant and policy.

A new role, grant or membership needs its guard in the roles spec, which fails until it has one.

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

The workflow migrates the database, updates the Workers, and waits for `https://api.trainwise.dev/health` to answer.
It also builds the trainwise.dev home page in [`site/`](../site/README.md) with vinext and deploys it as its own Worker on `trainwise.dev`, through Alchemy's `Website.Vinext`, which also makes a KV namespace for vinext's cache.
The deploy makes the waitlist form's Turnstile widget, a managed one shown only when Cloudflare needs the visitor to act; its site key is built into the page, and its secret goes only to the API.
The site's Worker gets no secret, only the binding to the API's `Waitlist` entrypoint.
The support console in [`console/`](../console/README.md) deploys as its own Worker too, built with vinext through `Website.Vinext`, on a route at `console.trainwise.dev` with no DNS record, behind the account's Zero Trust team, its Access applications and a Gateway DNS rule that only the owner's enrolled device resolves; it needs the owner's email in `CONSOLE_OWNER_EMAIL`.
It gets no database login and no secret, only the binding to the console API's `Console` entrypoint; that Worker gets the same `CLERK_SECRET_KEY` as the API, for its search.
Switching the production Clerk instance to waitlist mode, so the app accepts only invited people, is done by hand in Clerk's dashboard at launch.
Two deploys never run at once, and only the `prod` stage is deployed; any other stage gets its own copy of every resource.

- **Drift.** A deploy first puts back anything changed in Cloudflare, Neon, Grafana's notification policy or Better Stack by hand since the last one, to the last deploy's config, not the new one.
  When a hand change has to stay, such as the Secrets Store that adding the Coach's Anthropic key attaches to its gateway, change the config to match and deploy once with Repair drift turned off.
- **Approval.** The workflow runs in a GitHub Environment named `production`, which only `master` may deploy to.
  The repository's plan does not allow required reviewers, so starting the workflow is the approval.
- **Secrets.** The Environment's values reach only the deploy step, never the install before it, so no dependency's install script can read them.
- **The state passphrase.** Alchemy's record of what is deployed holds secrets, encrypted with `ALCHEMY_STATE_PASSPHRASE`.
  Losing the passphrase, or deploying with another, loses every secret in the record.
- **The Neon patch.** `@alchemy.run/neon` returns the owner's connection strings as plain text, so the record would hold the owner's password unencrypted, and the owner signs in past row-level security.
  A pnpm patch marks both as secrets, and pnpm fails the install when it no longer applies: drop it once Alchemy marks them itself, or move it to the new version.
- **Going back** means reverting on `master` and deploying again.
  A revert keeps any migration that has already run, which is safe because the database only changes in ways the live code survives.
  For data a deploy has damaged, Neon's point-in-time restore is the last resort.

`pnpm cloud:plan`, from `backend/`, shows what a deploy would change without changing anything.
It reads the same values a deploy does: copy `backend/.envrc.example` to `backend/.envrc`, run `direnv allow`, keep the 1Password CLI signed in, and sign Alchemy in once with `pnpm exec alchemy profile edit --add Cloudflare` and `--add Neon`.

To read production's logs, the repository's `.mcp.json` gives Claude Code a Cloudflare connection, `cloudflare`.
The first time, run `/mcp`, choose it, and allow only the account TrainWise deploys to, with read access only.

### Checking the Coach after a deploy

The tests use the fake Claude, so a few things are seen only against production.

- **9 December 2026**, one conversation of three messages: the gateway passes each call to Claude Opus 5.5 with the stored key, the Coach answers in 7 to 11 seconds, and later messages of a Conversation read the prompt cache.
- **14 December 2026**, a real run of the Coach eval, `coach:eval --real`: when the Coach raises its effort from low to high while drafting a Proposal, the next call still read 4,995 tokens from the cache, about the size of the instructions and tools.
  We read that as the instructions and tools surviving the change; the run shows token counts, not which blocks they came from.
  The whole run, 9 situations, cost $0.44.

The gateway logs nothing for a call that succeeds, so cache use is read in the Claude Console.
Clerk's Backend API makes sessions only on a development instance, so a scripted sign-in on production redeems a sign-in ticket through the Frontend API instead.

## Edge rules and budgets

A public address is scanned by bots within hours of going live, and one account in a loop could run up costs for everyone.
So Cloudflare's edge turns most of that away, and the Worker gives each signed-in athlete a budget for what costs money.

### At the edge

The deploy owns the whole custom rules, rate limiting and response header transform phases of the `trainwise.dev` zone, which stays on Cloudflare's Free plan.
Every deploy replaces each phase, so a rule added in the dashboard is wiped, and a rule for any other hostname in the zone must be added in the deploy's config.

- **An allowlist of paths.** Every path the API does not serve on `api.trainwise.dev` is blocked, such as `/.env`, so a new scanner needs no new rule.
  The rule names the API's hostname, so the site at `trainwise.dev` serves its own paths, and nothing there challenges or blocks a visitor or a crawler building a link preview.
  A new path outside `/v1/` is added to the list in the same change, and a unit test fails until it is.
- **No user agent, no entry.** The app and a browser always send one.
- **A rate limit by IP** on the paths that need no sign-in, and on `/waitlist`, the site's waitlist form: 10 requests in 10 seconds, then blocked for 10 seconds.
  The Free plan allows one such rule, matched on the path only, so it applies on every hostname in the zone, and the site's form shares it so a script cannot fill Clerk's waitlist.
  The webhooks are left out, since Intervals.icu may send many events from one address, and the API refuses a webhook without its secret or signature before it reaches the database.
- **The site's security headers** on every response from `trainwise.dev`, its static files included, which vinext's own `headers()` does not reach: the list in [`site/security-headers.json`](../site/security-headers.json).
  The rule names the site's hostname, so the API's responses stay as they were.
- **Bot Fight Mode is off**, because it can challenge the app's requests and the Free plan cannot exempt them.

No rule challenges a request or filters by country: the app and Intervals.icu cannot solve a challenge, and athletes travel abroad for races.

### Budgets in the Worker

Each costly operation has a budget per signed-in athlete, keyed by their Clerk user ID.

| What                                               | A minute | Why that number                                                                     |
| -------------------------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| Updates                                            | 60       | 60 pages of 100 Activities outpaces any history import, and caps an app in a loop   |
| Batches of Commands, up to 50 each                 | 60       | The same                                                                            |
| Connecting or disconnecting, erasing an account    | 10       | Room to retry, while one athlete cannot get TrainWise's Intervals.icu app throttled |
| Coach messages that call the model                 | 10       | Faster than anyone chats; the Spend Cap bounds the month                            |
| Every Coach request, waiting on an answer included | 60       | The app asks again every 3 seconds while another request answers, which only reads  |
| Drafts of a Season Plan                            | 3        | Room to ask again after a refusal, while a loop stores at most 180 Versions an hour |
| What-ifs                                           | 20       | Each plans the season twice; enough to try one after another                        |
| Exports and Export Token changes                   | 10       | Each Export reads a range of every Week's records; a person or a script needs few   |

- An athlete past a budget gets a 429 with `Retry-After` set to the budget's whole period, since the limiter does not say when its window ends.
- The Draft budget counts Commands, not requests, so a Draft past it is refused on its own as `too many drafts`, the rest of its batch is handled as usual, and the same Draft can be accepted when sent again.
- If the limiter itself fails, the request goes through and the error is reported, so an outage of rate limiting never takes a route down.
- Cloudflare counts each budget per location and only roughly, so a budget is a guard against runaway use, not an exact quota.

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
- **CI** runs the affected specs on a pull request and every spec on `master`, across 4 runners, each stopped after 10 minutes.
  Each runs one environment at a time, because two side by side on its 2 cores slowed every file.
- **10 seconds a file.** A spec file that takes longer fails, even when every test in it passed.
  The budget covers what the spec decides, its import, hooks and tests, not starting or resetting its environment.
  Each file prints that as its lane reset, longest for a runner's first file, which starts the containers too.
  When a file goes over, make it faster, split it, or move what it checks into a unit test; raising the budget only hides the cost from the next person.
  On a laptop running more than its cores carry, the overrun is printed and left to CI, where it always fails.
  A file past 7 seconds still passes but prints a warning, which CI shows on the run's summary.
- **Wait for a signal, never a time.** A test waits for a row or the end of an Import, up to 30 seconds, and stops the moment it comes.
- **Nothing retries.** A test that passes on a second try hides a fault, so a flaky test is fixed or deleted the same day.
- **Every weekday, in every run.** What happens today can hang on the weekday, as a Season Plan started on a Sunday has a first Week of one day, so a spec that sets up today would pass six days a week.
  `onEveryWeekday`, in `tests/weekdays.ts`, runs a check once for each of the seven weekdays, with the clock that many days ahead in the test and, through the `Test-Clock-Days-Ahead` header, in the API Worker for that request.
  A message that request records carries the clock in its payload to the jobs Worker, and so does every message its handler records, so a retry or a message asking again keeps the day.
  Both Workers honour it only when they run locally, as `domain/platform/test-clock.ts` describes; deployed, a message that carries one is handled at the real time.
  Cron Triggers, Workflows and the API's direct calls to the jobs Worker, such as clearing the calendar on a disconnect, keep the real clock.
  So does Postgres, whose `now()` orders rows and times leases on the way to the watch but never picks a day there.

## Where to start

| Path                | What it holds                                              |
| ------------------- | ---------------------------------------------------------- |
| `workers/api`       | The API Worker: routes, sessions, budgets                  |
| `workers/jobs`      | The jobs Worker: relay, handlers, Workflows, Cron Triggers |
| `domain/contexts`   | The bounded contexts, each with a README                   |
| `domain/engine`     | The Training Engine                                        |
| `domain/outbox`     | The outbox, its relay and handling once                    |
| `domain/erasure`    | Erasing an account                                         |
| `domain/db`         | The connection, the migrations and the roles               |
| `domain/simulation` | The Synthetic Athletes and their seasons                   |
| `domain/platform`   | Logging, error naming and what else every context shares   |
| `tests`             | The end-to-end scenarios, the fakes and the Coach's scores |
| `alchemy.run.ts`    | The cloud set-up                                           |
| `dev-env.ts`        | The local environment                                      |
