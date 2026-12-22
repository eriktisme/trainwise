# Providers

Where an Athlete's training comes from, and how their plan reaches their watch: it connects TrainWise to their Intervals.icu account, so every Activity their Garmin sends there can reach TrainWise, sends the Workouts of their approved Season Plan back to Intervals.icu's calendar, which passes them to the Garmin, and lets them disconnect at any time.

A Connection is the Athlete's permission for TrainWise to read their data at a Provider, and to send it their Workouts.
It holds the Athlete's ID at Intervals.icu, the access Intervals.icu granted, when they connected, and an access token, sealed so that nobody holding only the database can use it.
The token never leaves the API: the app learns only whether the Athlete is connected and since when.

## Connecting

Intervals.icu grants access through OAuth, as its forum post [Intervals.icu OAuth support](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759) describes.

```mermaid
sequenceDiagram
  participant App
  participant API
  participant ICU as Intervals.icu
  App->>API: POST /v1/providers/intervals/authorize
  API-->>App: authorize URL, with a sealed state and a PKCE challenge
  App->>ICU: opens it in the sign-in sheet
  ICU->>API: GET /providers/intervals/return?code&state
  API-->>App: trainwise://connect-intervals?code&state
  App->>API: PUT /v1/providers/intervals {code, state}
  API->>ICU: POST /api/oauth/token, with the client secret and the PKCE verifier
  API-->>App: connected, and since when
```

- **The return goes through the API**, because Intervals.icu takes an https address, and hands the code on to the app's own link, which closes the sign-in sheet.
- **The server exchanges the code**, so neither the client secret nor the PKCE verifier reaches the phone, and a code from the app alone is worth nothing.
- **TrainWise writes only the calendar.** Nothing else of the Athlete's at Intervals.icu is ever changed.
  Test: `asks Intervals.icu to read training and write only the calendar`.
- **Another account's training goes.** Connecting a different account at the same Provider removes the Activities and wellness the old one sent, in the same transaction, even when the Athlete disconnected in between.
  Connecting the same account again keeps them.
  Test: `removes the old account's Activities from the phone after a disconnect, and keeps them when the same account connects again`.

## Importing history

When an Athlete connects, the Import brings in every Activity Intervals.icu holds for them, so the app never opens empty.
It runs once per Connection, in the background, a page to a Workflow step, and asks for [measuring](#measuring-activities) and [wellness](#wellness) only after the last page, so neither holds the Activities back.

- **A disconnect waits for at most one page.** Each page's transaction holds the Connection until the page is stored, so the token is never sent once the disconnect commits.
  Test: `stops it after the page it was fetching, and the token is never used once disconnected`.
- **Nothing is read before the Athlete agrees** to the [use of their health data](../athletes/README.md#consents).
  One who agrees only after connecting gets no Import: the [nightly catch-up](#the-nightly-catch-up) brings their last 14 days.
  Test: `reads nothing from Intervals.icu for an Athlete who connects before agreeing to the use of their health data`.
- **It fails rather than skip or guess.** A page out of order, one that keeps failing, a refused token and an Import that stopped moving all end as `failed`, never running for ever.
- **Strava's Activities never arrive.** Intervals.icu's API lists an Activity it got from Strava as an empty stub, and sends no webhook for one.

### The request budget

Intervals.icu limits the requests one app sends, across all its Athletes, according to its [API terms](https://www.intervals.icu/api-terms/):

| Window               | Intervals.icu's limit                                        | What TrainWise keeps to      |
| -------------------- | ------------------------------------------------------------ | ---------------------------- |
| A day                | 100 per Athlete connected, at least 5,000 and at most 50,000 | 4,000, in a rolling 24 hours |
| A rolling 15 minutes | An eighth of the daily limit, at least 2,500                 | 2,000                        |
| A second             | About 10 from one address                                    | 5, and 2 in the background   |

- **Every job asks `IntervalsBudget` before each request**, one Durable Object for all Athletes, so the limits hold however many run at once.
  Connecting and disconnecting in the API do not ask, which is what the last 1,000 of the smallest daily allowance is for.
- **What an Athlete waits on goes first.** Measuring and the Import's wellness history take a background lane, with at most 1,000 requests a day, and a queue of their own.
  Test: `never makes another Athlete's Import take longer`.
- **One 429 holds everyone back**, for as long as its `Retry-After` asks.
- **Staging and production need separate OAuth clients.** Intervals.icu counts requests per client, so sharing one would spend one budget without either knowing.

## Disconnecting

An Athlete can always leave, whatever Intervals.icu or Hevy answers.

- **What is still to come goes first, best effort**: TrainWise's events on the calendar, or its routines in Hevy.
  An event left behind is only a planned workout the Athlete can delete.
- **Then the Connection is deleted, and only then is the token revoked**, so a slow Intervals.icu holds no transaction open and the token is gone either way.
  Test: `still deletes the token when Intervals.icu does not answer`.
- **Activities already brought in stay.**
- **Hevy documents no way to revoke a token**, so TrainWise forgets it, and the Athlete removes TrainWise in Hevy.

## Erasing an account

[Erasing](../../erasure/README.md) runs the other way round: the events still to come and the token at Intervals.icu go first, and the rows after, since nothing could revoke the token once it is gone.

- **If Intervals.icu does not answer, nothing is erased yet**, so the Athlete's retry still has the token.
  A Workout being sent, or a budget more than 5 seconds away, counts the same.
  Test: `deletes nothing while Intervals.icu cannot revoke, so a retry still holds the token to revoke`.
- **A token that is refused or does not open stops nothing**, since nobody can use it.
- **Hevy's routines are emptied best effort**, as for a disconnect.

## Sealing tokens

- **A token is useless to anyone holding only the database.** It is sealed with the Worker's `PROVIDER_TOKEN_KEY` and bound to its Athlete, so one copied into another Athlete's row does not open.
  Test: `opens only for the Athlete it was sealed for`.
- **Replacing that key means every Athlete connects again.** Alchemy makes it once and keeps it, encrypted, in its record of what is deployed.
- **The app never gets a token**, only whether the Athlete is connected and since when.
- **No log line, Sentry event or response carries one**, and no Workflow step keeps one.
  A log line takes only the fields `LogEntry` names, and `scrubEvent` keeps only an allowlist; `no-token-leaks.spec.ts` checks both.
- **A token leaves the Worker only for its own Provider**: in the `Authorization` header, and a Hevy refresh token only in the body of a request to Hevy's token endpoint.

## Thresholds and Zones

TrainWise copies the Athlete's Thresholds and Zones from Intervals.icu, so the [Athlete Profile](../athletes/README.md#thresholds-and-zones) always shows what they set there.
A Sync runs on connecting, every night, and when Intervals.icu's webhook says they changed.

- **The whole set is copied, or nothing.** A failure never leaves TrainWise with Thresholds Intervals.icu does not hold.
  Test: `changes nothing when Intervals.icu does not answer`.

## Webhooks

A run or ride reaches TrainWise within a minute or so of the watch syncing it to Intervals.icu, because Intervals.icu tells TrainWise about it, as the forum's [API Integration Cookbook](https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090) shows.

- **Intervals.icu signs nothing.** It sends a secret TrainWise chose in the body of every webhook, and anything without it is refused.
  Hevy signs its body with the client secret.
- **A webhook is never trusted for who or what it is about.** The jobs Worker looks the account up in TrainWise's own Connections, where one account may belong to several Athletes, and what is stored is only what each Athlete's own token reads.
  Test: `add a new Activity once for every real Athlete holding the account, and never again when sent twice`.
- **Record, answer, then work.** The Provider gets its 200 once the messages are committed, and all fetching waits in the queue: Intervals.icu hangs up after about 2 seconds, and Hevy wants an answer within 5.
- **A repeat records nothing new**, since each message's ID comes from its event.
- **A burst costs one request.** The last message about an Activity asks for all of them.
  Test: `fetch an Activity once for a burst of webhooks about it`.
- **`WELLNESS_UPDATED` is an assumed name.** No Intervals.icu document gives it, so check the `webhook received` log line and change `workOf` if the real one differs.

When webhooks stop arriving, open your Intervals.icu settings, find TrainWise under your apps, and open Manage App.
The Webhook URL, the secret and the ticked types must be those in [`first_deploy.md`](../../../first_deploy.md#5-intervalsicu-the-oauth-app).
A 401 in the API's logs for the webhook path means the secret differs; no request at all means the URL or the ticks are wrong, or Intervals.icu is not sending.

### Syncing Activities

Every webhook about an Activity is the same work: ask Intervals.icu for it again, and store, replace or remove it.
Only this request brings the parts of an Activity, such as each repeat, which [matching](../training/README.md#matching-activities-to-workouts) compares step by step; a list never carries them.

- **No transaction is open while a Provider answers**, for any job but the Import.
  The write holds the Connection and stores nothing if it was replaced meanwhile, so a reconnect to another account gets nothing from the old one.
  Test: `stores nothing a request sent for a Connection since replaced brought back`.
- **A slow fetch never brings back what a webhook removed since.**
  Test: `never brings back an Activity removed after a fetch of it began`.

### The nightly catch-up

A webhook can be missed, so each night TrainWise lists the last 14 days again and stores what changed.
It does not look for deletions: an Activity whose deletion was missed stays until a later webhook names it.

#### Noticing silent webhooks

The catch-up hides an outage: a ride only arrives up to a day late, and nothing fails.
So it also counts the Activities a webhook should have announced, and reports `IntervalsWebhooksSilent` to Sentry when there are any.

- **It notices webhooks stopping for the whole app**, such as after a changed Webhook URL.
  One Athlete's missed webhook goes unnoticed while others still arrive.
- **It never fails the catch-up.**
  Test: `leaves the pass synced when the last webhook cannot be read`.

### Measuring Activities

A list of Activities never says how fast a run's best 5 km was.
So once an Activity is stored, `app/measure-activities.ts` works out from Intervals.icu:

- for a run, its Best Efforts, its pace at each heart rate and how far its heart rate drifted;
- for a ride with power, its power curve, with its best 20 minutes, and for a long one its heart-rate drift;
- for both, the climb, the device and [time in zones](../training/README.md#time-in-zones).

What must hold while it does:

- **None is not the same as not yet.** An Activity measured with no bests keeps an empty list and one still waiting keeps null, so the phone knows a year is complete before it calls a best new.
  Test: `carries an empty power curve, so the phone tells it from one not measured yet`.
- **Pace curves are undocumented**, so an odd answer or a refusal costs only a run's Best Efforts, never the rest of the batch or the Connection.
- **The nightly catch-up asks too**, so whatever still waits is measured a batch at a time.
- **What it changes asks for new [Forecasts](../planning/README.md#forecasts)** in the same transaction.

### Wellness

Readiness needs each morning's sleep, resting heart rate and heart-rate variability, so TrainWise copies them from Intervals.icu into [`wellness`](../wellness/README.md).

- **Asked for four ways**: the Import for up to ten years, a webhook for the last 14 days, the phone's Update for the last 3 until this morning's sleep is in, and every night for the last 14, for what the others missed.
- **What is stored matches the answer, only for the days asked about**, so a value corrected or removed at Intervals.icu follows, and no other day is touched.
- **Its subjective fields are not read**, such as soreness and mood, since the Check-in asks for those only when they matter.

### A lost Connection

Once a Provider refuses the Athlete's access for good, TrainWise marks the Connection lost and calls that Provider no more until they connect again.
The app says so on Home, and the training already brought in stays.

- **One odd refusal never loses it.** Intervals.icu must refuse the Athlete's own account too, and Hevy must refuse to renew the token.
  Tests: `keeps the Connection when one Activity is refused but the account still reads, and tries again later` and `loses the Connection when Hevy refuses a request and then will not renew the token`.
- **Only the Connection the request was sent for is marked**, so a late refusal of an old token never loses a new one.

## Sending Workouts to the watch

An Athlete follows a Workout on their watch, so every run and ride of the next seven days of their approved Season Plan appears on their Garmin, with its steps and targets, without them doing anything, and each Goal Event of those days appears as a race.
TrainWise puts each one on the Athlete's Intervals.icu calendar as a planned workout or race, and Intervals.icu passes it to Garmin Connect, which sends it to the watch.
That last step is Intervals.icu's own: it happens only while the Athlete has "Upload planned workouts" switched on in the Garmin part of their Intervals.icu settings, which then uploads about the next week of their calendar, as the forum thread [Upload planned workouts to Garmin Connect](https://forum.intervals.icu/t/upload-planned-workouts-to-garmin-connect/1521) describes.
No test here can see that step; the fake Intervals.icu stops at the calendar.

```mermaid
sequenceDiagram
  participant Planning as planning
  participant Jobs as jobs Worker
  participant Budget as IntervalsBudget
  participant ICU as Intervals.icu
  Planning->>Planning: approving a Draft records "deliver workouts"
  Jobs->>Jobs: takes the Athlete's lease, then reads the approved Version and the Deliveries, as the Athlete
  Jobs->>Budget: reserve a time for one request
  Jobs->>ICU: POST /api/v1/athlete/{id}/events/bulk?upsert=true
  Jobs->>Budget: reserve a time, if any Workout is no longer planned
  Jobs->>ICU: PUT /api/v1/athlete/{id}/events/bulk-delete
  Jobs->>Jobs: stores each event's ID and status while the lease holds, then frees it
```

- **What is sent.** The Workouts of the current Season Plan, the Version the Athlete approved last, as [`planning`](../planning/README.md#season-plans) keeps it; a Draft is never sent, since the plan changes only when the Athlete approves.
  An approved Week reaches the watch as its days come within seven days.
  Those seven start with the Athlete's own today, in the [time zone](../athletes/README.md#time-zone) their phone last sent, so a new Version never adds, replaces or deletes an event on a day already past for them, where Intervals.icu may have paired it with what they did, while a change to today's Workout does reach the watch.
  Today is in them only until it is done: once an Activity is [matched](../training/README.md#matching-activities-to-workouts) to a Workout of today, through `workoutDoneOn`, the seven start tomorrow, and today's event stays as it was done.
  Approving at 00:30 their time leaves yesterday's event as it was.
  Until their phone has sent a zone, the seven start with the first day not yet begun anywhere but in the furthest east, UTC+14, so the day itself is in step only from about 10:00 UTC the day before, and what a new Version changes for today reaches the app but not the calendar.
  Runs, rides and Goal Events: strength stays in the app, since the watch cannot track sets.
- **When.** A `deliver workouts` message is recorded when the Athlete approves a Draft, when they connect, and every night for each real Athlete whose Connection works, so the seven days move on by one each day.
  Only the newest message of a burst asks Intervals.icu, as a later one sends everything an earlier one would.
- **Goal Events.** Each Goal Event the plan races on a day in the window is sent as a race, with category `RACE_A`, `RACE_B` or `RACE_C` from its [Priority](../../../../GLOSSARY.md), A, B or C, its name, type `Run` or `Ride`, and no steps, since it is raced rather than followed.
  Its key is its day and its Goal Event, such as `2026-12-09/race-{id}`, so a race never shifts the places of that day's runs and rides, and a changed Priority or name updates it in place.
- **The format.** Each Workout becomes an event in Intervals.icu's `EventEx` shape, from its [OpenAPI document](https://intervals.icu/api/v1/docs): category `WORKOUT`, `start_date_local` at the start of its day, type `Run` or `Ride`, its name, `moving_time`, and its steps as `description`, in the text syntax of Intervals.icu's [Workout Builder Syntax Quick Guide](https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701), which Intervals.icu turns into the steps the watch shows.
  A ride's targets are watts, such as `- Work 8m 238-263w`, a run's a pace per kilometre, such as `- Work 8m 4:05/km-4:18/km Pace`, and where TrainWise knows neither, the heart-rate Zone, such as `Z4 HR`, since the guide documents no target in beats per minute; a step with no target at all is sent by time alone.
  Repeats are a block such as `Main set 3x`, which Intervals.icu repeats whole, recovery included, so a set of 4 with a recovery is a `Main set 3x` block of work and recovery followed by the last work step alone, and the watch shows 3 recoveries, only between the work, as the plan's minutes count them.
- **Once each.** Each event carries an `external_id` made from the Athlete and the Workout's [key](../planning/README.md), `keyedWorkoutsOf`, its day and its place among that day's runs and rides, such as `trainwise:{athlete}:2026-12-09/0`.
  `createMultipleEvents` with `upsert=true` updates the event this OAuth app made with the same `external_id` rather than adding one, so sending again after a lost answer, a retry or a reconnect never makes a duplicate.
  One Intervals.icu account may be connected to several Athletes, so the Athlete's ID keeps each one's events apart.
- **Kept in step.** `providers.deliveries` holds a Delivery per Workout sent: its key, its day, Intervals.icu's event ID, what was sent, and where it stands.
  A Workout unchanged since it was sent is not sent again, one that changed is sent again and updated in place, and one no longer planned on a day still to come is deleted with `deleteEventsBulk` by its `external_id`, which ignores one already gone.
  A Delivery of a day past everywhere is forgotten here, even when nothing else changed, and left as it is there; with a zone too, so an Athlete who flies west, where that day is today again, still has its Deliveries for removing what a new Version drops.
  A move to another day is a deletion and a new event, since the key holds the day.
- **Status.** Each Delivery is `sending` while TrainWise asks, `sent` once Intervals.icu answered, with its event ID, or `failed`, with why: `unreachable`, which passes on its own, `no calendar access`, for a Connection without `CALENDAR:WRITE` or a 403, or `not connected`.
  Each Delivery a run saves as `sent` or `failed` is logged as `workout delivery ended`, with whether it reached the calendar before its day began for the Athlete, as [Service level objectives](../../../README.md#service-level-objectives) describes.
  `workoutDeliveriesOf` answers them for the app by the Workout's ID, `workoutIdOf` of its key, so the phone finds each beside the Workout it holds; an Update carries them, and the app's On your watch screen shows them.
  An answer that leaves out an event's `external_id`, which the OpenAPI document allows, still counts as sent, with the event ID TrainWise knew before, if any.
- **Retries.** A 429, a 5xx or no answer marks the Deliveries `failed` and `unreachable`, then throws `RetryLater`, so the queue tries again later, as [When a message keeps failing](../../../README.md#when-a-message-keeps-failing) describes, and the next night's run tries again in any case.
  A 401 marks the Connection [lost](#a-lost-connection), as every request does.
- **Acting for the Athlete.** It runs as a Sync of Activities does: it reads as the Athlete through `asRealAthlete` in a short transaction, so a Synthetic Athlete is never sent anything, and asks Intervals.icu through `IntervalsBudget` with no transaction open.
  Every write, `sending`, `failed` or `sent`, is a short transaction that holds the Connection with `FOR SHARE` and writes only while it is still the one the run started on, so a disconnect meanwhile never has its forgotten Deliveries put back.
  If another Version was approved while it was sending, the last of them records another `deliver workouts`.
- **One run at a time.** Two runs for one Athlete could otherwise interleave, a queue retry beside a newer message, so that an older plan's request lands last while the newer run stores its own as `sent`, and the calendar keeps the older plan for good.
  So a run first takes a lease, the Athlete's row in `providers.delivery_leases`, set by the database's clock, and reads the plan only once it holds it.
  The lease is a table of its own rather than columns on the Connection, since an Import holds the Connection `FOR SHARE` while it fetches a page, and taking a lease there would wait for it.
  A run that finds it held answers `busy` and throws `RetryLater`, so the queue asks again once the other is done; a run frees it when it ends.
  A lease runs out after two minutes, longer than a run's two requests and their waits can take, so a run that dies never holds it for good, and every write checks it still holds the lease: one that lost it saves nothing as sent, marks what it sent to be sent again and asks again, since another run may have stored its own after this one's request landed.
  A lease rather than a stamp the writes compare, because only a lease keeps the older request from reaching Intervals.icu at all; a stamp would find out only after the calendar had changed.
  A lease names the Connection it was taken on, so a new Connection never waits for one, and a disconnect deletes it.
- **Disconnecting and erasing.** Before the token goes, TrainWise deletes its own events still to come from the Athlete's calendar, by their `external_id`, through `IntervalsBudget`, and forgets their Deliveries; events of days that may already be past stay, as the Athlete's record of what was planned, with today counted as still to come once the Athlete's zone is known and until its Workout is done, as for sending.
  `clearIntervalsCalendar` does it in the jobs Worker, which holds the budget, and takes the lease first, with one fixed ID, so no run lands an event after the deletion: it keeps the lease until the Connection is gone.
  While a run is sending, it answers `unavailable` rather than wait.
  A disconnect clears it best effort, as it revokes: the API asks the jobs Worker through its `CALENDAR` service binding first, then deletes the Connection however that went, and logs `intervals calendar not cleared` with the reason; leaving TrainWise never waits on Intervals.icu, and an event left behind is only a planned workout the Athlete can delete.
  Erasing clears it as part of the step that must succeed, as [Erasing an account](#erasing-an-account) describes.
  Connecting another Intervals.icu account forgets the Deliveries and leaves the old account's calendar as it is; connecting the same account again finds them by their `external_id`.

## Sending strength sessions to Hevy

An Athlete who lifts with [Hevy](https://www.hevy.com) finds their next strength sessions there as routines, with each exercise, set, rep, rest and weight, and the sessions they finish there come back to TrainWise as Activities, so they never type a workout twice.
Hevy is the second Provider, `hevy`, beside Intervals.icu, and uses the same `providers.connections`, `providers.deliveries` and `providers.delivery_leases` rows, keyed by Provider.
Its public API is described by its [OpenAPI document](https://developers.hevy.com/openapi.json).

- **Connecting.** Hevy grants access through OAuth, as its [authentication guide](https://developers.hevy.com/authentication) describes, with the same steps as [Intervals.icu](#connecting): `POST /v1/providers/hevy/authorize` answers `https://hevy.com/oauth/authorize` with a sealed state, Hevy returns the browser to `/providers/hevy/callback`, which hands the code and state on to `trainwise://hevy`, and the app sends them with `PUT /v1/providers/hevy`.
  The API exchanges the code at `https://hevy.com/api/token` with the client secret, form-encoded; Hevy takes no PKCE, so the sealed state alone ties the return to the Athlete who started it.
  The answer carries an access token that lasts an hour, a refresh token, and the account's `user_id`, kept as `provider_athlete_id`, which Hevy's webhook names.
  Both tokens are sealed as a [token is sealed](#sealing-tokens); a code Hevy refuses answers 409 `refused`, a state too old or someone else's 409 `expired`, and Hevy not answering 502 `unavailable`, and neither token reaches a log line or a refusal, which `no-token-leaks.spec.ts` proves.
  The scopes, `read-workout`, `modify-routine` and `read-exercise`, are fixed on the OAuth app, so the Connection's `scope` says what the app asks for.
  Connecting a different Hevy account removes the Activities and routine IDs of the one before; its Activities go even when the Athlete disconnected in between, as with [Intervals.icu](#connecting).
  A Connection made before OAuth, with a pasted API key, was marked lost and its key forgotten by the `hevy_oauth` migration, so its Athlete connects again.
- **Renewing.** Each job opens the access token, and one that runs out within 5 minutes is renewed first, with the refresh token at the same endpoint.
  Each refresh token works once and the answer brings the next, so only the job that claims the Connection, by setting `refreshing_until` 30 seconds ahead, renews it, and saves the new pair before using it; a job that finds it claimed tries again later, and a claim a crashed job left runs out by itself.
  Only a refresh Hevy refuses marks the Connection [lost](#a-lost-connection).
  A request Hevy answers 401 is sent once more with a token renewed then, though it had not run out, and one refused even then was refused alone, as a 403 other than the routine limit is: Hevy does not say which a request outside the OAuth app's scopes gets.
  Such a request fails as `forbidden`, with Hevy's status in the jobs Worker's log line, such as `forbidden 403`, and the Connection, the routines and the reading of workouts go on.
  A renewal reads the Connection again once it holds the claim, so a job never spends a refresh token another job has already used.
  A job that crashes after Hevy renewed but before saving loses the only working refresh token, so that Connection is lost at the next renewal and the Athlete connects again.
- **What is sent.** The next two strength Workouts of the approved Season Plan, from the same first day as [Sending Workouts to the watch](#sending-workouts-to-the-watch), each as a routine in a folder named `TrainWise`.
  Two, because a free Hevy account holds 4 routines in all, and the Athlete may keep their own.
  Each routine is named by its day and template, such as `Tue 15 Dec · Strength maintenance`, and each exercise carries its Hevy exercise template, sets with reps or seconds, rest, and the planned kilograms, or a note to pick a weight that leaves a number of reps in reserve.
- **Once each.** The two routines are fixed slots, kept in `providers.hevy_routines` with Hevy's routine and folder IDs and what was last sent, and updated in place with `PUT /v1/routines/{id}`.
  A slot with no routine ID first adopts the routines already in the `TrainWise` folder, oldest first, and only then makes one, so sending again after a lost answer, or after reconnecting, never adds a routine.
  A routine the Athlete deleted in Hevy answers 404, and is made again.
  A slot whose Workout left the plan becomes `TrainWise: nothing planned`, rather than being deleted, since Hevy's API cannot delete a routine.
- **When.** The same `deliver workouts` message that sends to Intervals.icu sends to Hevy after it, on approval, on connecting and every night, under its own lease.
- **Statuses.** Each strength Workout sent has a Delivery, which the app shows as on Hevy, waiting, or failed with its reason; `routine limit` means Hevy refused a new routine because the account already holds 4.
- **Reading back.** A `sync hevy workouts` message reads `GET /v1/workouts/events?since=` for the last 14 days.
  It is recorded when Hevy's webhook says a workout was saved, every night, and when the phone asks for an [Update](../../../README.md), at most once each 5 minutes, since the webhook says nothing of a workout changed or deleted.
  Each finished workout becomes a strength Activity, its load from its minutes at the strength factor of the [engine](../../engine/README.md), and a deleted one is removed, so reading again changes nothing; [matching](../training/README.md#matching-activities-to-workouts) then pairs it with its Workout.
  The Activity keeps the workout's exercises in the order done, each with its Hevy exercise template and every set's kind, reps, kilograms, seconds and metres, so the phone can show what was lifted.
  A field in a shape Hevy's spec does not give reads as not recorded rather than failing the read, and a set kind Hevy adds later counts as a working set.
  A workout stored before exercises were kept gets them the next time it is read, which the 14 days of each read reach.
- **Disconnecting.** `DELETE /v1/providers/hevy` renames each routine `TrainWise: disconnected` and empties it, best effort, then forgets both tokens, the Deliveries and the routine IDs; Hevy documents no way to revoke a token, so the Athlete removes TrainWise and the routines in Hevy.
- **The webhook.** Hevy sends `POST /providers/hevy/webhook` with `{"type": "workout.created", "workoutId", "userId"}` whenever a connected account saves a new workout, signed in `Hevy-Signature` as `sha256=` and the hex HMAC-SHA256 of the raw body, keyed with the client secret.
  The API checks the signature over the body as it arrived, in constant time, and refuses anything else with a 401; with no client secret set, every webhook is refused.
  As with [Intervals.icu's webhooks](#webhooks), it never trusts who the webhook is about: it hands `userId` to the jobs Worker's `receiveHevy`, on the same `WEBHOOKS` binding, which records a `sync hevy workouts` message for every real Athlete holding that account, named after the workout, so Hevy sending it again records nothing new.
  Hevy wants a 200 within 5 seconds and sends again after 1, 5 and 15 minutes otherwise; once the last fails it removes the app's webhook URL and emails its owner, who adds it again on [the app's page](../../../first_deploy.md#5b-hevy-the-oauth-app).
  Any other `type` is answered and ignored.

### The Athlete's Exercise List

An Athlete who connected Hevy can have the Coach put any exercise from their Hevy exercise list into a strength session, their own custom exercises included, not only the twenty or so of the [engine's catalogue](../../engine/README.md#strength-exercises).
The list, the Exercise List in [`GLOSSARY.md`](../../../../GLOSSARY.md), comes from `GET /v1/exercise_templates` with the Athlete's own access token, a hundred to a page, and TrainWise keeps a copy of it, so a search never waits on Hevy.
Hevy answers it only for an OAuth app with the `read-exercise` scope; for one without, the read fails as `forbidden`, the Athlete has no copy, and the Coach keeps to the catalogue.

- **The copy.** `providers.hevy_exercises` holds one row per exercise: Hevy's ID, title, type, primary and secondary muscle groups, equipment and whether it is custom, each as Hevy says it, since its list uses types such as `bodyweight_weighted` that its spec does not name.
  Each read replaces the copy whole, so an exercise deleted in Hevy goes too, and only while the Connection it read with still stands; a read that fails partway keeps the copy as it was.
- **When it is read.** A `sync hevy exercises` message, which the jobs Worker handles as it does `sync hevy workouts`, is recorded on connecting, and by a search that finds the copy over a week old or finds nothing, so an exercise just made in Hevy turns up on the next search.
  The search's message is named after the Athlete and the quarter hour, so however often the Coach searches, Hevy is asked for the list at most four times an hour; Hevy publishes no rate limit, and a 429 waits as long as its `Retry-After` says.
  A Synthetic Athlete never asks.
- **Searching.** `searchExerciseListOf` finds the titles holding every word of the search in any order, each whole, as the start of a word, or within a typo or two by length, or the search written together over whole words, such as `pushup` for Push Up; it narrows by Hevy's muscle group, primary or secondary, and equipment, and answers the best fits first.
  With no copy, such as for an Athlete without Hevy, it answers that there is no list, so the Coach keeps to the catalogue.
- **Choosing one.** `listedExercisesOf` answers the exercises of the copy with the IDs the Coach names, which the engine sizes from its closest catalogue Exercise, as [Changing one Workout's Exercises](../../engine/README.md#changing-one-workouts-exercises) describes; the routine sent to Hevy names it by its own ID.
- **To the phone.** `exerciseListOf` answers the copy while `hevyInUse` says the Connection works, which the Update sends on its last page whenever it was read again since the copy the phone names, so the phone can swap and search offline.
- **Marks.** Disconnecting keeps the Athlete's [liked and avoided exercises](../planning/README.md#liking-and-avoiding-exercises) but leaves them unused, and connecting again puts them to use, in the same transaction as the Connection.
- **Leaving.** Disconnecting, connecting another Hevy account and erasing the account delete the copy.

## Background jobs

The Import and every later Sync need the token from a background job.
A job that works for one Athlete runs in that Athlete's scope, as a request does, and reads the token through this context.
`trainwise_jobs`, the role for queries across athletes, may read only `athlete_id`, `provider`, `provider_athlete_id` and `lost_at` of `providers.connections`, so the nightly run can find who is connected, and on `providers.imports` only `athlete_id`, `status` and `advanced_at` of real Athletes, for the [stalled sweep](#importing-history).
That keeps every Athlete's tokens out of reach of a query that looks across athletes.
It reads `provider_athlete_id` to find the Athletes a [webhook](#webhooks) names, and `lost_at` so the nightly run leaves a lost Connection out.

## Testing

Nothing here ever calls the real Intervals.icu.
`tests/fake-intervals` is a stand-in for its OAuth endpoints, with a consent page, single-use codes, PKCE checks and revocation, and for its list of Activities, in the same shape, holding 400 made-up Activities by default.
A test sets how many it holds, with Strava stubs and a trip to another time zone if it asks, fails the next requests with a status such as 429, fails the next revocations through `/_fake/revocations/fail`, or holds one until it lets it go, through its `/_fake` paths; `POST /_fake/activities/pace` with `{"ms": 2000}` slows every page, to watch progress on a phone.
The Import's unit specs run it in memory, with steps that keep and retry results as a Workflow does.
It also serves one Activity by its ID, and through `/_fake/activities/upload`, `/_fake/activities/{id}/change` and `/_fake/activities/{id}/delete` a test adds, changes and deletes one as an Athlete would; `/_fake/webhooks/send` then sends a webhook about it to the API, with the secret the test gives in its body, as Intervals.icu would.
It also lists wellness, 60 made-up days by default with no HRV every fifth night, which `POST /_fake/wellness` sets to another number of days and `POST /_fake/wellness/{day}` changes, as a watch syncing a night or an Athlete correcting a day would; `/_fake/wellness/hold` holds the next list until `/_fake/wellness/release`, and `/_fake/wellness/mark` gives one account's every day a resting heart rate of its own, so a test can tell which account a stored value came from.
It also answers the athlete and sport-settings endpoints, with Intervals.icu's default seven Zones; changing a sport's settings there, with `PUT /api/v1/athlete/{id}/sport-settings/{id}` as Intervals.icu's own app does, is how a spec changes a Threshold at Intervals.icu.
It also keeps a calendar, with the bulk event endpoints in Intervals.icu's shape, which answers 403 to a token granted no `CALENDAR:WRITE`; `GET /_fake/events` lists every event on it, and `/_fake/events/fail` fails the next writes, before they are applied or, with `applied`, after, as a lost answer would.
The unit specs reach it in memory; the integration specs and the local environment run it as a Worker, as [Intervals.icu](../../../README.md#intervalsicu) describes.
The same Worker stands in for Hevy, from `tests/fake-intervals/hevy.ts`: under `/hevy` it serves the OAuth app's consent page, with Allow and Deny, single-use codes and single-use refresh tokens for its own client, `FAKE_HEVY_CLIENT`, and it answers the API with each account's bearer token, 401 to any other, lists the same exercise templates to every account, 26 built-in ones from a published export of Hevy's list, two of them cardio machines, and one custom, `FAKE_CUSTOM_EXERCISE`, keeps folders, routines and workouts per account, ten to a page, and refuses a fifth routine with 403 `routine-limit-exceeded`, as a free account does.
`POST /_fake/hevy/workouts` finishes a workout from the first routine of the `TrainWise` folder, `/_fake/hevy/webhooks/send` sends the signed webhook for it to the address a test gives, `GET /_fake/hevy/routines` lists every routine, `/_fake/hevy/revoke` takes TrainWise's access to an account away, `/_fake/hevy/expires-in` shortens the next access tokens and `/_fake/hevy/refreshes` counts renewals, and `/_fake/hevy/fail` fails the next requests.

## Tables

`providers.connections`, one row per Athlete and Provider, in the context's own `providers` schema, `providers.imports`, the progress of each Connection's Import, also one row per Athlete and Provider, `providers.deliveries`, one row per Workout sent to a Provider, `providers.delivery_leases`, the [one run at a time](#sending-workouts-to-the-watch) sending for each Athlete and Provider, `providers.hevy_routines`, the Athlete's two [Hevy routine slots](#sending-strength-sessions-to-hevy), and `providers.hevy_exercises`, the copy of [the Athlete's Exercise List](#the-athletes-exercise-list).
Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
One Intervals.icu account may be connected to several Athletes, so `provider_athlete_id` is not unique, and a webhook that names it reaches every Athlete connected to that account.
The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on the first five, and `SELECT`, `INSERT` and `DELETE` on `providers.hevy_exercises`, which is only ever replaced, each with its own policy on `athletes.current_athlete_id()`; no query across athletes reads `providers.deliveries`, `providers.delivery_leases`, `providers.hevy_routines` or `providers.hevy_exercises`.
`trainwise_jobs` reads three columns of `providers.imports`, as [Background jobs](#background-jobs) says.

## Entry points

`index.ts` exports `startConnectingIntervals`, `finishConnectingIntervals`, `disconnectIntervals`, `intervalsConnectionOf`, which answers the Connection without its token, and `appReturnUrl`, for the return.
For the Import it exports `importIntervalsHistory`, which the jobs Worker's Workflow runs, `intervalsImportOf`, its progress, `reserveRequest` and `pauseBudget` with `INTERVALS_LIMITS`, which the `IntervalsBudget` Durable Object keeps its budget with, and `failStalledImports`, the hourly sweep.
For the Sync of Thresholds it exports `syncIntervalsThresholds` and `athletesConnectedToIntervals`; for wellness, `syncIntervalsWellness`, `askForMorningWellness`, which the API's Update calls, `askForNightlyWellness` and `wellnessWindowOf`, which reads a message's window.
For webhooks it exports `IntervalsWebhookBody` and `webhookEventsOf`, which the API reads a webhook with, and `receiveIntervalsWebhook`, which the jobs Worker records its messages with; for the Sync of Activities, `syncIntervalsActivity`, `catchUpIntervalsActivities` and `checkIntervalsAccess`.
For sending Workouts it exports `deliverIntervalsWorkouts`, `workoutDeliveriesOf` with its `WorkoutDelivery` type, and `clearIntervalsCalendar`, which the jobs Worker's `IntervalsCalendar` entrypoint runs for a disconnect.
For Hevy it exports `startConnectingHevy`, `finishConnectingHevy`, `HEVY_APP_RETURN_URL`, `HevyWebhookBody`, `isFromHevy`, `receiveHevyWebhook`, `disconnectHevy`, `hevyConnectionOf`, `deliverHevyWorkoutsOf`, `syncHevyWorkoutsOf`, `askForHevyWorkouts` and `athletesConnectedToHevy`; for the Exercise List, `syncExerciseListOf`, `searchExerciseListOf`, `listedExercisesOf`, `exerciseListOf`, `hevyInUse` and `keepExerciseListFor`, which only the Coach's eval uses, to give a Synthetic Athlete a list.
For the [support console](../../console/README.md#the-checks) it exports `connectionStatesOf`, `intervalsImportStatusOf` and `deliveriesOf`, which read no token, account or content; a Delivery still `sending` after its lease ran out is answered as `stopped`.
For erasing an account it exports `revokeIntervalsBeforeErasure`, `clearHevyBeforeErasure` and `providersEraser`.
