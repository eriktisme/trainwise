# Backend

`README.md` has what is here.
These are the rules that cost the most when missed.

- New behaviour goes into a bounded context, `domain/contexts/<name>/`, in its `domain`, `app`, `adapters` or `queries` layer.
  The domain layer is plain TypeScript with no I/O; ports are declared in `app` and implemented in `adapters`.
  Another context or a Worker reaches a context only through its `index.ts`.
- The Training Engine, `domain/engine`, stays pure and outside the contexts.
  It imports no context and reads no database, network, clock or randomness, so the same inputs and version give the same Season Plan; a context maps its records onto the engine's own input types.
- A changed engine decision is approved, never slipped in.
  Update the golden plans with `-u`, read their diff, and bump `ENGINE_VERSION` with its fingerprint, as `domain/engine/README.md` describes under Golden scenarios.
- Contexts, types, tables and functions take their names from `GLOSSARY.md`.
  A planned session is a `Workout` and a recorded one an `Activity`, so a name never makes a reader guess which is meant.
  A new domain idea gets its glossary entry, through `.claude/skills/domain-modeling/SKILL.md`, before it gets code.
- A repository is bound to one user when it is made.
  No port method takes a user ID, so one person's data cannot be read with another's session.
- A context's adapters touch only its own Postgres schema.
  A reference to another context's record is a plain ID with no foreign key, and its data is read through that context's `index.ts`.
- Every table carries `athlete_id`, policies per command for `trainwise_api` that call `athletes.current_athlete_id()`, only the grants the code uses, and `FORCE ROW LEVEL SECURITY`.
  Copy the pattern in `README.md`; the row-level security spec fails on a table without them.
- A query across athletes runs as `trainwise_jobs`, and each of its policies leaves Synthetic Athletes out through `athletes.real_athlete_ids()`, so made-up training is never counted as real.
  The row-level security spec fails on a table without one.
- A new table with an `athlete_id` joins its context's eraser in the same change, with `trainwise_erasure`'s grants and policies, so erasing an account leaves none of its rows.
  `domain/erasure/erasure.integration.spec.ts` fails until it does, and `domain/erasure/README.md` shows how.
  It joins the context's copier too, or is left out by name with a reason, as `domain/data-copy/README.md` says.
- A policy never trusts an Athlete ID the code sets.
  It derives the Athlete from `app.user_id` through `athletes.current_athlete_id()`.
  Only `trainwise_console`'s policies take a name, the Athlete an operator looks at, through `athletes.console_athlete_id()`; never grant that function to another role.
- `trainwise_console` never reads health data: grant it single columns, only those the console shows, and never a reason, an input or a text that could hold some.
  `domain/db/roles.integration.spec.ts` lists every column it has.
- Only `trainwise_console_health` reads health data for an operator, and each of its policies asks `console.open_health_athlete_id()`, never a name the code sets, so the database refuses a read once it is closed or the 15 minutes are over.
- What an athlete wrote to support is read only by `trainwise_console_tickets`, one ticket at a time, in the transaction that wrote its Audit Line; never grant it another table, or another login those words.
- Every method of the console API that reads or changes an Athlete calls `recordAudit` first, in the same transaction, with the reason the operator chose, never a default.
  `domain/console/README.md` says how to add one.
- A Worker connects as its own login, `trainwise_worker`, `trainwise_jobs_worker`, `trainwise_console`, `trainwise_console_health`, `trainwise_console_tickets` or `trainwise_support`, never as the owner.
  The owner bypasses row-level security; only migrations use it.
- The jobs Worker's login inherits nothing, and each transaction takes one role with `SET LOCAL ROLE`.
  A new role, grant or membership gets its guard in `domain/db/roles.integration.spec.ts`, which fails until it has one.
- TrainWise never changes a Threshold or a Zone itself; it only mirrors Intervals.icu.
  Only `trainwise_mirror`, which only the jobs Worker's login may take, writes them, through `mirrorThresholds`; never grant a write on them to `trainwise_api`.
  The same holds for an Entitlement, which mirrors RevenueCat, through `storeEntitlement`.
- No rule or trigger on an app table.
  Either runs as the table's owner, past every grant and policy, so `domain/db/roles.integration.spec.ts` refuses both.
- A message is recorded with `recordMessage` in the transaction of the change it announces, and carries IDs, never a person's data, because it waits in Cloudflare's queue for days.
  Never call the jobs Worker's relay from inside a transaction: `connect` asks for it once the transaction commits, so a relay never sends a message that could still roll back.
- A handler's writes happen only in the transaction `handleOnce` gives it.
  Only those are done once; a call to another service from a handler must be safe to repeat.
- Every row the app creates gets its ID on the phone, as a UUIDv7, and every write the app sends is idempotent.
  The app retries whatever it sent while offline, so a write that arrives twice must change nothing the second time.
- Every write the app sends is a Command, handled by the context that owns it, through `POST /v1/commands`.
  Its handler refuses a broken rule with `refused(reason, message)` and throws only for a fault, since a throw stops the Athlete's batch until it is sent again; `domain/contexts/sync/README.md` has the steps.
- Code in another top-level area is imported through its alias, `@/domain/...` or `@/tests/...`, from `tsconfig.aliases.json`.
- A Worker's name, compatibility settings and variable names live in its `wrangler.json`.
  `alchemy.run.ts` reads them from there, so the local environment and the deploy cannot drift.
  A binding added to one is added to the other in the same change, and `deploy/settings.spec.ts` fails until it is.
- Expected outcomes are returned as unions, and faults are thrown.
  A log line names an error through `errorIdentity`, never by its message, and never carries a person's data.
- A line a service level objective counts is named through `OBJECTIVE_EVENTS` in `domain/platform/log.ts`, never renamed by accident, and checked by the integration test of its path, as `README.md` under Service level objectives describes.
- A migration must work with the code that is live when it runs.
  A deploy migrates before the new Workers go live, and phones keep old app versions for weeks, so a drop or a rename waits for a later deploy, as `README.md` under Changing the database describes.
  No migration is ever run backwards.
- A new path the API serves outside `/v1/` is added to `workers/api/src/edge.ts` in the same change.
  The edge blocks every other path, and `edge.spec.ts` fails until it is listed.
- A deploy is the Deploy workflow, which a person starts from `master`, never `alchemy deploy` from a machine.

## Integration tests

They need Docker and take seconds each, so they are kept for what only the real thing can prove.
`README.md`, under Testing, has the full list and the reasons.

- An integration test only for what needs real Postgres or the Worker runtime.
  Every validation branch and error case of a use case is a unit test through its port with an in-memory adapter; an HTTP endpoint or sync command gets one integration test that it works and one that it is refused.
- An integration spec starts its environment with one `startTestEnvironment` call whose `with` is a written-out list of only the Workers it needs, so `dev-env affected` can read which it starts.
  A new Worker's service in `dev-env.ts` names its `sources`, or a change to it runs no spec.
- An integration spec asserts what the system did, not what it set up.
  It drives the system through its own entry points, and waits for a positive signal, never a sleep, before asserting that something did not happen.
- An integration spec that plans from today calls `onFixedWeekday()`, in `tests/weekdays.ts`, so it never fails on only some days of the week.
  One whose result hangs on the nightly run or Postgres's `now()` cannot, since both keep the real clock.
- Clerk, Intervals.icu and Claude are faked at their HTTP boundary, as `tests/clerk.ts` fakes Clerk.
  A test that reaches the network fails when a service is down, not when the code is wrong.
- A spec file's own import, hooks and tests finish within 10 seconds, or it fails on a pull request, and on a laptop unless other work overloads it; on `master` it only warns.
  Make it faster, split it, or move what it checks into a unit test; never raise the budget in `tests/scenarios/budget.ts` to fit one file.
- Nothing retries, so a flaky test is fixed or deleted the same day.
  A test that passes on its second try hides a fault in the code or in the test.
