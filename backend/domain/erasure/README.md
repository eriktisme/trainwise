# Erasing an account

An Athlete can ask for everything TrainWise keeps about them to be erased, from Delete my account in the app's account menu.
When their User is deleted at Clerk instead, such as by the owner in Clerk's dashboard, TrainWise erases the same, as [a User deleted at Clerk](#a-user-deleted-at-clerk) describes.
Illness, injury and surgery are health data, and what someone trains for and how they train says a lot about them, so erasing leaves nothing that could be tied back to them.

## What the Athlete sees

The app asks twice, naming what goes, stops syncing and closes the phone's database, then sends `DELETE /v1/me`, which answers once nothing is left.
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
  participant PostHog
  participant Anthropic as Anthropic, through AI Gateway
  participant Clerk
  App->>API: DELETE /v1/me
  API->>API: finds the User's Athlete, without making one; refuses a Synthetic Athlete
  API->>Jobs: Erasure.erase(athleteId, userId)
  Jobs->>Budget: reserve a time for one request
  Jobs->>ICU: DELETE /api/v1/disconnect-app, with the Athlete's token
  Jobs->>PostHog: POST persons/bulk_delete, the User's ID, with their events
  Jobs->>Anthropic: DELETE each Message Batch the Coach sent that is still recorded
  Jobs->>Jobs: one transaction holding the User's lock alone, as trainwise_erasure: every context's eraser, then the erased User remembered
  Jobs-->>API: erased
  API->>API: checks the User has no Athlete left
  API->>Clerk: DELETE /v1/users/{id}
  API-->>App: erased
```

1. **The Athlete.** The API looks up the signed-in User's Athlete, and never makes one, so a retry after the rows are gone goes straight to Clerk.
   A Synthetic Athlete is refused with 403 `synthetic athlete`: its training is made up and seeded for demos, and erasing one would only make the seed make it again.
2. **The token.** The jobs Worker deletes TrainWise's events still to come from the Athlete's Intervals.icu calendar, then revokes their token at Intervals.icu with `DELETE /api/v1/disconnect-app`, each after reserving a time with the same `IntervalsBudget` every Import and Sync asks, as [`providers`](../contexts/providers/README.md#erasing-an-account) describes.
   A token Intervals.icu already refuses counts as revoked, and one that does not open, such as one sealed with an old key, can be used by nobody, so neither stops erasing.
   If Intervals.icu does not answer, or the budget is spent for more than 5 seconds, nothing is deleted and the API answers 503 `unavailable` with `Retry-After`, so the token is still there to revoke on the retry.
   A request that will not wait that long reserves nothing, so it costs no Import a request.
   So while Intervals.icu is down, however long, every retry answers 503 and nothing is erased; the Athlete's rows stay whole until it answers again.
   Then, if the Athlete connected Hevy, it renames and empties the two routines TrainWise made there, best effort: Hevy's API cannot revoke a token, so a Hevy that does not answer never holds erasing up, and the Athlete removes TrainWise in Hevy.
3. **The product events.** The jobs Worker deletes the PostHog person named by the User's Clerk ID, with every event the app sent, through PostHog's `persons/bulk_delete` and `POSTHOG_PERSONAL_API_KEY`, as [PostHog](../../README.md#posthog) describes.
   PostHog queues the deletion and answers the same for a person it never had, such as a Synthetic Athlete's or one whose phone had no PostHog key, so a retry finishes.
   If PostHog does not answer, or is busy or failing, nothing is deleted and the API answers 503 `unavailable` with `Retry-After`, or a minute, so the Athlete is still there to say whose person to delete on the retry.
   Any other answer, such as a 401 for a revoked key, is TrainWise's own fault: it throws `PostHogRefused` with its status and no ID, which the API reports to Sentry and answers 500, and the queue retries for a User deleted at Clerk.
   Without a key, as locally, the call is skipped.
4. **The Coach's batches.** The jobs Worker deletes at Anthropic each Message Batch the Coach sent for a prepared Proposal that is still recorded in `coaching.batches`, since Anthropic keeps a batch's requests and results for 29 days, as [When the Coach acts on its own](../contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes.
   Each is deleted once its turn ends, so usually there is none.
   One still running is cancelled first, and Anthropic deletes it only once that ends, so the API answers 503 `unavailable` with a `Retry-After` of a minute, and the retry deletes it.
   It answers the same while Anthropic is busy, failing or out of reach, giving up on a call after 10 seconds with no retry, so a stalled gateway never holds the request for minutes.
   A send with no batch recorded yet, on its way or with its answer lost, is never waited on: it is kept as a lost send, by its custom ID alone, which erasing keeps, and the hourly sweep deletes any batch it made once that ended, as [Sent once](../contexts/coaching/README.md#when-the-coach-acts-on-its-own) describes.
   One Anthropic no longer has counts as deleted.
   Any other refusal, such as a 401 for a rotated gateway token or a 402, is TrainWise's own fault: nothing is deleted, the API reports `ClaudeRefused` with its status, and no ID, to Sentry, logs `erasure failed`, and answers 503 `unavailable` with a minute's `Retry-After`, so the batches are still recorded to delete once someone fixes it.
5. **The rows.** In one transaction, acting for the Athlete through `asRealAthlete`, and only if the Athlete is still the User's the API named, the jobs Worker takes `trainwise_erasure` with `SET LOCAL ROLE` and moves the [audit log](#the-audit-log)'s lines about them to a random ID, then runs every context's eraser, listed in `ERASERS` in `index.ts`.
   Either every row goes or none does, so an Athlete is never left half erased with part of their data still showing.
   A batch a Workflow recorded since step 4 makes it delete nothing and answer 503 `unavailable`, so the retry deletes that batch first; holding the User's lock alone, the transaction sees every send recorded, and once the Athlete is gone none can be.
   The same transaction adds the User to `athletes.erased_users`, so a request still carrying their session makes them no new Athlete, as [what is guaranteed](#what-is-guaranteed) explains.
6. **The User.** The API checks the User has no Athlete left, since deleting them at Clerk cannot be undone, then deletes the User at Clerk through its Backend API, with `CLERK_SECRET_KEY`, which signs them out everywhere and stops them signing in again.
   A User Clerk no longer has counts as deleted.
   When Clerk is unreachable, busy or failing, with a 429 or a 5xx, the API answers 503 `unavailable` with Clerk's `Retry-After`, or a minute, and the retry finds no Athlete and goes straight to Clerk.
   Any other answer, such as a 401 for a revoked key or a 422, is TrainWise's own fault, which no retry fixes until someone does: the API reports `ClerkRefused` with its status, and no ID, to Sentry, logs `erasure failed`, and still answers 503, since the rows are already gone and the retry only has Clerk left to do.

Each step done twice changes nothing, so the same request, sent again after any failure, finishes the erasure.
The app sends it again when the Athlete taps Try again.

## A User deleted at Clerk

A User can also be deleted outside the app, in Clerk's dashboard or through its Backend API.
Clerk then sends a `user.deleted` webhook, through Svix, to `POST /webhooks/clerk`, which `workers/api/src/edge.ts` serves without a session.

1. **The signature.** `clerkWebhookOf` checks the webhook's Svix signature with `CLERK_WEBHOOK_SIGNING_SECRET`, and refuses with 401 one that does not match, has none, or was signed more than five minutes from now, so a captured webhook cannot be sent again later.
   A missing secret, or one not shaped as Clerk's `whsec_` secrets are, answers 500, logs `webhook failed` and reports `ClerkWebhookSecretMalformed` to Sentry, so it is not mistaken for a bad signature; Svix keeps trying until it is fixed.
   Any other event answers 200 and does nothing.
2. **The ask.** In one transaction, the API finds the User's Athlete, without making one, and records an `erase account` message for it, named after the Athlete, so a second delivery records nothing new, and answers 200.
   A User with no Athlete, such as one already erased through Delete my account, answers 200 and logs `erasure skipped`.
   A Synthetic Athlete's User answers 200 and records nothing, as `DELETE /v1/me` refuses to erase one.
3. **The erasure.** The jobs Worker takes steps 2 to 5 above for that Athlete, and skips step 6, since Clerk has already deleted the User.
   While Intervals.icu or PostHog is unavailable, or a batch of the Coach's is still being cancelled, it throws `RetryLater`, so the queue tries again for about a day, as [When a message keeps failing](../../README.md#when-a-message-keeps-failing) describes; the erasure deletes the message with the Athlete's other rows.
   If Intervals.icu stays unavailable longer than that, the message is set aside as dead and reported to Sentry as `MessageDeadLettered`, `erase account`, and clearing its `relayed_at` and `dead_at` sends it again.

The webhook does not wait for the erasure, since Svix gives up on an endpoint that keeps failing, and a message in the outbox is retried and reported by TrainWise itself.

## What is guaranteed

- **Nothing is left behind by work already running.** Every transaction that acts for a User, every request and every job through `asRealAthlete`, holds that User's advisory lock, shared, from its first statement; the erasing transaction holds it alone.
  So erasing waits for each one already running, such as a History Import page holding the Connection while it fetches, and each one after sees the rows gone.
  `providersEraser` also runs first, so a page holding the Connection finishes before its Activities are deleted, even without the lock.
- **No request makes the User a new Athlete.** A session token Clerk signed before the deletion still passes the API's check until it expires, about a minute later, since the API checks signatures without calling Clerk, and a User Clerk has not yet deleted can still sign in.
  So signIn refuses a User in `athletes.erased_users` with 401, which the app treats as signed out, and a request after erasing finds no Athlete and makes none.
  The row holds the User's Clerk ID and when they were erased, nothing else, and the nightly run forgets it a day later, long after Clerk has deleted the User and their last session has run out.
- **What is not guaranteed.** If Clerk refuses for longer than that day, a User Clerk still has can sign in again and gets a new, empty Athlete; the refusal was reported to Sentry from its first retry.

## Each context's eraser

An eraser, the `Eraser` type in `domain/db/eraser.ts`, names every table a context keeps an Athlete's rows in and deletes them.
`eraserOf` makes one for tables with an `athlete_id`; `athletes` deletes the Athlete itself last, since `athletes.current_athlete_id()`, which every policy calls, finds the Athlete through that row, and `outbox` finds its handled records through the Athlete's messages.

A new table joins its context's eraser in the same change, or `KEPT` in `erasure.integration.spec.ts` with the reason it holds nothing about a person.
That spec reads every table in the app's schemas from the catalogue and fails until each is named by an eraser or kept, and until `trainwise_erasure` may delete from every table an eraser names, through a policy of its own.
A new context adds its eraser to `ERASERS`, after `providersEraser` and before `athletesEraser`.

## The audit log

What an operator did in the [support console](../../../console/README.md) stays on record after the Athlete is gone, as the [audit log](../console/README.md) promises, but no longer names them.
In the erasing transaction, `eraseFromAudit` gives all their lines one new random ID, kept nowhere else, and marks them `erased`, so the console shows "Erased Athlete 4f2c" and nobody can work back to who that was.

- **A failed erasure changes nothing.** The lines move back with everything else in the transaction, and the retry moves them to another random ID.
- **No line written meanwhile keeps the real ID.** An operator's look holds the User's lock, shared, as every transaction for them does, so erasing waits for one already open, and one that starts after finds no Athlete.

The update has no filter: Postgres would hold the new random ID to a policy for reading as well, so the update policy alone keeps it to the Athlete's own lines.

## The role

`trainwise_erasure` holds `DELETE`, and `SELECT` on the one column each delete is filtered by, on every table an eraser names.
Every policy of its own is `athlete_id = (SELECT athletes.current_athlete_id())`, or the same match on the Athlete's `id`, or, for a handled record, that its message is the Athlete's.
So the role can only ever delete or change the rows of the Athlete whose User the transaction names, even with a delete that forgets its filter.
It holds `UPDATE` on two columns of one table, the audit log's Athlete ID and whether it is erased, and its policy lets it move only its own Athlete's lines, only to an ID that is not theirs, and only marked erased.
Besides that, it may add the transaction's own User to `athletes.erased_users`, and the nightly run takes it to forget a row there, whose policy lets it delete only one older than a day.
Only the jobs Worker's login holds it, with `INHERIT FALSE`, and takes it for the erasing transaction alone, after `asRealAthlete` has named the User.
`domain/db/roles.integration.spec.ts` fails on any other privilege, policy, function, role or schema it gains.

## What is kept

Nothing about the Athlete at Clerk, at PostHog, at Intervals.icu, which no longer lists TrainWise, or in Postgres beyond one day.
At Anthropic, nothing in a Message Batch, except one a send whose answer was lost made: that stays until the first hourly sweep after it ended, under a day for most and at most about 25 hours, and `coaching.lost_sends` keeps that send's custom ID and time, which name no one, until then.

- **Postgres.** Not the Athlete, their Profile, Thresholds, Availability, time off, Goal Events, Season Plan Versions and approvals, Activities, the IDs of Activities removed and their place in the Update, their sleep, resting heart rate and heart-rate variability, Connections and their sealed Intervals.icu token and Hevy key, Import progress, the Workouts sent to their watch and to Hevy, the IDs of their Hevy routines, where each stands and the lease of the run sending them, the ledger of Commands they sent, their outbox messages or the handled records of those.
  Only their Clerk ID stays in `athletes.erased_users`, for a day, as [what is guaranteed](#what-is-guaranteed) explains.
  There are no anonymous counters, since nothing yet needs them.
- **The audit log.** What operators did stays, under a random ID that points to no one, as [the audit log](#the-audit-log) describes.
- **The Athlete's Intervals.icu calendar.** The planned Workouts and races TrainWise put there for days still to come are deleted before the token is revoked, in the same step, so a 503 and the retry delete what is left; those of days that may already be past stay, as the Athlete's own record, as [`providers`](../contexts/providers/README.md#sending-workouts-to-the-watch) describes.
- **The Athlete's Hevy account.** The two routines TrainWise made stay, renamed `TrainWise: disconnected` and emptied when Hevy answers, with the workouts the Athlete logged, which were always theirs; TrainWise stays listed among their connected apps in Hevy until they remove it, though it holds no token any more.
- **Webhooks.** An Intervals.icu webhook that arrives after the erasure names an account no Connection holds any more, so it records nothing.
- **Messages in flight.** A message relayed to Cloudflare's queue before the erasure still arrives, carrying the Athlete's ID and nothing else; its handler finds no Athlete through `asRealAthlete` and does nothing.
  Its handled record holds only the message's own random ID, and the nightly run forgets it after 14 days.
  The queue forgets the message within its 4 days.
- **Workflows.** A History Import's Workflow instance is named after the Athlete's ID and when they connected, and keeps them as its parameters, until Cloudflare's retention for Workflow instances removes it.
- **Logs and Sentry.** They never carry a person's data, as [Errors and Sentry](../../README.md#errors-and-sentry) explains; an erasure logs `erasure erased` and `account erased`, and a refusal at Clerk `erasure failed`, with no ID.
- **Intervals.icu** keeps the Athlete's own account and training, which were never TrainWise's; it only stops listing TrainWise as connected.
- **Backups.** Neon's point-in-time restore keeps the database's history for its retention window, after which the erased rows are gone from it too.

Exporting an Athlete's data before erasing it is not part of this yet.
