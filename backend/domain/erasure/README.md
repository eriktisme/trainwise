# Erasing an account

An Athlete can ask for everything TrainWise keeps about them to be erased, from Delete my account in the app's account menu.
Illness, injury and surgery are health data, and what someone trains for and how they train says a lot about them, so erasing leaves nothing that could be tied back to them.

## What the Athlete sees

The app asks twice, naming what goes, then sends `DELETE /v1/me`, which answers once nothing is left.
The app then signs out and deletes the phone's own database file for that person, as [`mobile/README.md`](../../../mobile/README.md#deleting-an-account) describes.
With no signal, the app says erasing needs a connection and sends nothing.

## How it works

```mermaid
sequenceDiagram
  participant App
  participant API
  participant Jobs as jobs Worker
  participant Budget as IntervalsBudget
  participant ICU as Intervals.icu
  participant Clerk
  App->>API: DELETE /v1/me
  API->>API: finds the User's Athlete, without making one; refuses a Synthetic Athlete
  API->>Jobs: Erasure.erase(athleteId)
  Jobs->>Budget: reserve a time for one request
  Jobs->>ICU: DELETE /api/v1/disconnect-app, with the Athlete's token
  Jobs->>Jobs: one transaction as trainwise_erasure: every context's eraser
  Jobs-->>API: erased
  API->>Clerk: DELETE /v1/users/{id}
  API-->>App: erased
```

1. **The Athlete.** The API looks up the signed-in User's Athlete, and never makes one, so a retry after the rows are gone goes straight to Clerk.
   A Synthetic Athlete is refused with 403 `synthetic athlete`: its training is made up and seeded for demos, and erasing one would only make the seed make it again.
2. **The token.** The jobs Worker revokes the Athlete's Intervals.icu token at Intervals.icu with `DELETE /api/v1/disconnect-app`, after reserving a time with the same `IntervalsBudget` every Import and Sync asks, as [`providers`](../contexts/providers/README.md#erasing-an-account) describes.
   A token Intervals.icu already refuses counts as revoked, and one that does not open, such as one sealed with an old key, can be used by nobody, so neither stops erasing.
   If Intervals.icu does not answer, or the budget is spent for more than 5 seconds, nothing is deleted and the API answers 503 `unavailable` with `Retry-After`, so the token is still there to revoke on the retry.
3. **The rows.** In one transaction, acting for the Athlete through `asRealAthlete`, the jobs Worker takes `trainwise_erasure` with `SET LOCAL ROLE` and runs every context's eraser, listed in `ERASERS` in `index.ts`.
   Either every row goes or none does, so an Athlete is never left half erased with part of their data still showing.
4. **The User.** The API deletes the User at Clerk through its Backend API, with `CLERK_SECRET_KEY`, which signs them out everywhere and stops them signing in again.
   A User Clerk no longer has counts as deleted; any other failure answers 503 `unavailable`, and the retry finds no Athlete and goes straight to Clerk.

Each step done twice changes nothing, so the same request, sent again after any failure, finishes the erasure.
The app sends it again when the Athlete taps Try again.

Between the rows going and Clerk deleting the User, the User could still sign in, and a request would make them a new, empty Athlete, which the retry erases too.
A session token Clerk signed before the deletion still passes the API's check until it expires, at most a minute later, since the API checks signatures without calling Clerk.
A second phone still signed in could send a change in that minute and make an empty Athlete with it; TrainWise assumes one phone per Athlete for now, as [`planning`](../contexts/planning/README.md#sending-a-command-twice) says.

## Each context's eraser

An eraser, the `Eraser` type in `domain/db/eraser.ts`, names every table a context keeps an Athlete's rows in and deletes them.
`eraserOf` makes one for tables with an `athlete_id`; `athletes` deletes the Athlete itself last, since `athletes.current_athlete_id()`, which every policy calls, finds the Athlete through that row, and `outbox` finds its handled records through the Athlete's messages.

A new table that holds an `athlete_id` joins its context's eraser in the same change.
`erasure.integration.spec.ts` reads every such table from the catalogue and fails until an eraser names it, and until `trainwise_erasure` may delete from every table an eraser names.
A new context adds its eraser to `ERASERS`, before `athletesEraser`.

## The role

`trainwise_erasure` holds only `DELETE`, and `SELECT` on the one column each delete is filtered by, on every table an eraser names.
Every policy of its own is `athlete_id = (SELECT athletes.current_athlete_id())`, or the same match on the Athlete's `id`, or, for a handled record, that its message is the Athlete's.
So the role can only ever delete the rows of the Athlete whose User the transaction names, even with a delete that forgets its filter.
Only the jobs Worker's login holds it, with `INHERIT FALSE`, and takes it for the erasing transaction alone, after `asRealAthlete` has named the User.
`domain/db/roles.integration.spec.ts` fails on any other privilege, policy, function, role or schema it gains.

## What is kept

Nothing that names the Athlete, in Postgres, at Clerk or at Intervals.icu's end of TrainWise.

- **Postgres.** Nothing: not the Athlete, their Profile, Thresholds, Availability, time off, Goal Events, Activities, Connection and its sealed token, Import progress, the ledger of Commands they sent, their outbox messages or the handled records of those.
  There are no anonymous counters, since nothing yet needs them.
- **Messages in flight.** A message relayed to Cloudflare's queue before the erasure still arrives, carrying the Athlete's ID and nothing else; its handler finds no Athlete through `asRealAthlete` and does nothing.
  Its handled record holds only the message's own random ID, and the nightly run forgets it after 14 days.
  The queue forgets the message within its 4 days.
- **Workflows.** A History Import's Workflow instance is named after the Athlete's ID and when they connected, and keeps them as its parameters, until Cloudflare's retention for Workflow instances removes it.
- **Logs and Sentry.** They never carry a person's data, as [Errors and Sentry](../../README.md#errors-and-sentry) explains; erasing logs `erasure erased` and `account erased`, with no ID.
- **Intervals.icu** keeps the Athlete's own account and training, which were never TrainWise's; it only stops listing TrainWise as connected.
- **Backups.** Neon's point-in-time restore keeps the database's history for its retention window, after which the erased rows are gone from it too.

Exporting an Athlete's data before erasing it is not part of this yet.
