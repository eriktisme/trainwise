# Providers

Where an Athlete's training comes from, and how their plan reaches their watch and the gym.

It connects TrainWise to an Athlete's Intervals.icu account, so what their watch recorded arrives by itself and the Workouts of their approved Season Plan go back to the watch.
It connects Hevy the same way for strength, and lets them leave either at any time.

A Connection is the Athlete's permission for TrainWise to read their data at a Provider and to send it their Workouts.

## Where to start

| To change                                       | Start at                                           |
| ----------------------------------------------- | -------------------------------------------------- |
| What another context or a Worker may call       | `index.ts`                                         |
| Any request to Intervals.icu for an Athlete     | `app/ask-intervals.ts`                             |
| Any request to Hevy for an Athlete              | `app/ask-hevy.ts`                                  |
| What a Provider's answer becomes in TrainWise   | `domain`, one file for each kind of answer         |
| What goes to the watch, or to Hevy              | `domain/delivery.ts`, `domain/hevy.ts`             |
| How fast TrainWise may ask Intervals.icu        | `domain/budget.ts`                                 |
| The routes and webhooks, or what a message does | `workers/api/src/providers.ts`, `workers/jobs/src` |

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
- **No training or wellness is read from Intervals.icu before the Athlete agrees** to the [use of their health data](../athletes/README.md#consents).
  Nor are finished workouts from Hevy, though its [Exercise List](#the-athletes-exercise-list) is, and Workouts are sent to both.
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
- **One 429 to a job's request holds every job back**, for as long as its `Retry-After` asks.
  One to revoking a token or exchanging a code does not.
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
- **Events of days already past stay** in the Athlete's calendar, as their own record of what was planned.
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

- **A refusal of one thing never loses it.** When Intervals.icu answers 401 to one Activity, its streams or a calendar request, TrainWise reads the account once more, and only a refusal of that loses the Connection.
  A 401 to a request about the whole account, such as the list of Activities, Thresholds or wellness, loses it at once.
- **A 403 depends on what was asked.** To the list of Activities or the account itself it counts as a 401; to anything else only that request is refused, such as wellness or a calendar the Athlete did not grant.
  Pace curves never lose it, whatever the answer.
- **Hevy's refusals are about one request** until it refuses to renew the token, which loses the Connection: a 401 is tried once more with a renewed token, and a 403 is not.
  Tests: `keeps the Connection when one Activity is refused but the account still reads, and tries again later` and `loses the Connection when Hevy refuses a request and then will not renew the token`.
- **Only the Connection the request was sent for is marked**, so a late refusal of an old token never loses a new one.

## Sending Workouts to the watch

Every run and ride of the next seven days of the approved Season Plan appears on the Athlete's Garmin with its steps and targets, and each Goal Event as a race.
TrainWise puts them on the Intervals.icu calendar, and Intervals.icu passes them on.

- **The last step is Intervals.icu's own.** It happens only while the Athlete has "Upload planned workouts" on in the Garmin part of their Intervals.icu settings, which uploads about the next week of their calendar, as the forum thread [Upload planned workouts to Garmin Connect](https://forum.intervals.icu/t/upload-planned-workouts-to-garmin-connect/1521) describes.
  No test here can see it.
- **A Draft is never sent**, since the plan changes only when the Athlete approves.
- **A day already past for the Athlete is never changed**, as Intervals.icu may have paired it with what they did.
  Today can change until its Workout is done.
  Until their phone has sent a [time zone](../athletes/README.md#time-zone), today counts as past, so a change to today's Workout reaches the app but not the watch.
  Test: `leaves today's event as it is once its Workout is done`.
- **A Workout is its day and its place that day**, the [key](../planning/README.md) planning gives it, so sending again updates the same event, and a move to another day is a deletion and a new event.
  Test: `reaches the calendar exactly once, even when the answer is lost and it is sent again, and its status says so`.
- **One run at a time.** Two for one Athlete could interleave, so that an older plan's request lands last and the calendar keeps it for good.
  A run takes a lease before it reads the plan, and one that lost its lease saves nothing as sent; clearing the calendar takes the same lease, so nothing lands after it.
  Test: `sends nothing while another run for the Athlete is sending, so an older plan never lands last`.

## Sending strength sessions to Hevy

An Athlete who lifts with [Hevy](https://www.hevy.com) finds their next strength sessions there as routines, and the sessions they finish come back as Activities, so they never type a workout twice.
Hevy's [OpenAPI document](https://developers.hevy.com/openapi.json) describes its API and its [authentication guide](https://developers.hevy.com/authentication) its OAuth, which takes no PKCE.

- **A refresh token works once.** Only the job that claims the Connection renews it, and it saves the new pair before using it.
  Test: `is left to the job already renewing it, so no single-use refresh token is spent twice`.
- **TrainWise keeps two routines and reuses them**, in a `TrainWise` folder.
  A free Hevy account holds only 4, and Hevy's API cannot delete one, so a routine with no Workout is emptied.
  Test: `puts the next two in the TrainWise folder once, even when sent again after TrainWise lost their IDs`.
- **A routine is not sent again for its notes alone**, since that would undo what the Athlete changed on it in Hevy, so what they lifted last time is as of when its session last changed.
  Test: `is left as it is, so nothing the Athlete changed on it in Hevy is undone`.
- **Hevy's webhook speaks only of new workouts**, so TrainWise also reads the last 14 days every night and when the phone asks for an Update, which finds what was changed or deleted.
- **Hevy removes the webhook URL after its retries fail**, 1, 5 and 15 minutes later, and emails the app's owner, who adds it again on [the app's page](../../../first_deploy.md#5b-hevy-the-oauth-app).

### The Athlete's Exercise List

An Athlete who connected Hevy can have any exercise from their Hevy list in a strength session, their own custom ones included, not only those of the [engine's catalogue](../../engine/README.md#strength-exercises).

- **A search never waits on Hevy.** It reads TrainWise's copy, and one that is old or finds nothing asks for a fresh copy for the next search.
- **Without a copy, the Coach keeps to the catalogue**, as for an Athlete without Hevy or an OAuth app without the `read-exercise` scope.
  Test: `keeps the Connection when Hevy refuses the exercise list, so strength sessions still go to Hevy and finished ones come back`.
- **Leaving Hevy deletes the copy but keeps the [liked and avoided exercises](../planning/README.md#liking-and-avoiding-exercises)**, unused until they connect again.

## Background jobs

A job reads a token only as the one Athlete it works for, through `asRealAthlete`, so nothing is fetched or sent for a Synthetic Athlete.
`trainwise_jobs`, which looks across Athletes, may read who is connected and which Import stalled, but never a token.
Test: `tell a query across athletes who is connected, never a token`.

## Limits

The numbers an athlete notices, each changed only together with its constant.
All of them are defaults, not the owner's choices.

| What                                          | Limit                                                                       | Held by                                |
| --------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------- |
| Time to approve at Intervals.icu or Hevy      | 10 minutes                                                                  | `APPROVAL_WINDOW_MS`                   |
| An Import that stopped moving shows as failed | After 2 hours                                                               | `STALLED_AFTER_MS`                     |
| Workouts on the watch                         | 7 days, today included                                                      | `deliveryWindow`                       |
| Strength sessions in Hevy                     | The next 2                                                                  | `HEVY_SLOTS`                           |
| A run or ride whose webhook was missed        | Caught the next night, when from the last 14 days; a missed deletion is not | `CATCH_UP_DAYS`                        |
| A Hevy workout changed or deleted             | Followed by the next night, when from the last 14 days                      | `HEVY_LOOKS_BACK_DAYS`                 |
| Wellness history                              | Up to 10 years                                                              | `WELLNESS_HISTORY_YEARS`               |
| This morning's sleep is looked for            | At most once an hour, on an Update                                          | `MORNING_WELLNESS_EVERY_MS`            |
| Hevy is read when the app updates             | At most once every 5 minutes                                                | `HEVY_READ_EVERY_MS`                   |
| Pace at a heart rate                          | Runs of the last year, after 10 minutes                                     | `PACE_WITHIN_MS`, `WARM_UP_SECONDS`    |
| Heart-rate drift of a ride                    | Rides of 90 minutes or more, in the last six weeks                          | `LONG_RIDE_SECONDS`, `DRIFT_WITHIN_MS` |

## Owner choices

- Liked and avoided exercises are kept but unused while Hevy is disconnected, and connecting again brings them back: ask before changing it (`setExerciseMarksInUse`).

## Testing

Nothing here ever calls the real Intervals.icu or Hevy.
`tests/fake-intervals` stands in for both, in memory in the unit specs and as a Worker in the integration specs and the local environment.
Its `/_fake` paths let a test, or you, act as the Athlete or make a request fail.
A comment above most says what it does; `POST {"ms": 2000}` to `/_fake/activities/pace` slows every page, to watch an Import on a phone.
An integration spec may raise the budget's pace with the `intervalsPaceFactor` setting of `startTestEnvironment`, rather than wait for a pace the fake never asks for.
