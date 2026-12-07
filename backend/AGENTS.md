# Backend

`README.md` has what is here.
These are the rules that cost the most when missed.

- **New behaviour goes into a bounded context, `domain/contexts/<name>/`, in its `domain`, `app`, `adapters` or `queries` layer.**
  The domain layer is plain TypeScript with no I/O; ports are declared in `app` and implemented in `adapters`.
  Another context or a Worker reaches a context only through its `index.ts`.
- **Contexts, types, tables and functions take their names from `GLOSSARY.md`.** A planned session is a `Workout` and a recorded one an `Activity`, so a name never makes a reader guess which is meant. A new domain idea gets its glossary entry, through `.claude/skills/domain-modeling/SKILL.md`, before it gets code.
- **A repository is bound to one user when it is made.** No port method takes a user ID, so one person's data cannot be read with another's session.
- **A context's adapters touch only its own Postgres schema.** A reference to another context's record is a plain ID with no foreign key, and its data is read through that context's `index.ts`.
- **Every table carries `athlete_id`, policies per command for `trainwise_api` that call `athletes.current_athlete_id()`, only the grants the code uses, and `FORCE ROW LEVEL SECURITY`.** Copy the pattern in `README.md`; the row-level security spec fails on a table without them.
- **A policy never trusts an Athlete ID the code sets.** It derives the Athlete from `app.user_id` through `athletes.current_athlete_id()`.
- **A Worker connects as `trainwise_worker`, never as the owner.** The owner bypasses row-level security; only migrations use it.
- **Every row the app creates gets its ID on the phone, as a UUIDv7, and every write the app sends is idempotent.** The app retries whatever it sent while offline, so a write that arrives twice must change nothing the second time.
- **Code in another top-level area is imported through its alias, `@/domain/...` or `@/tests/...`,** from `tsconfig.aliases.json`.
- **A Worker's name, compatibility settings and variable names live in its `wrangler.json`.** `alchemy.run.ts` reads them from there, so the local environment and the deploy cannot drift. A binding added to one is added to the other in the same change.
- **Expected outcomes are returned as unions, and faults are thrown.** A log line names an error through `errorIdentity`, never by its message, and never carries a person's data.
- **An integration spec starts its environment with one `startTestEnvironment` call whose `without` is a written-out list**, so `dev-env affected` can read which Workers it starts.
  A new Worker's service in `dev-env.ts` names its `sources`, or a change to it runs no spec.
- **An integration spec asserts what the system did, not what it set up.** It drives the system through its own entry points, and waits for a positive signal before asserting that something did not happen.
- **Never deploy without being asked.**
