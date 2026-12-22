# Providers

Where an Athlete's training comes from, and how their plan reaches their watch: it connects TrainWise to their Intervals.icu account, so every Activity their Garmin sends there can reach TrainWise, sends the Workouts of their approved Season Plan back to Intervals.icu's calendar, which passes them to the Garmin, and lets them disconnect at any time.

A Connection is the Athlete's permission for TrainWise to read their data at a Provider, and to send it their Workouts.
It holds the Athlete's ID at Intervals.icu, the access Intervals.icu granted, when they connected, and an access token, sealed so that nobody holding only the database can use it.
The token never leaves the API: the app learns only whether the Athlete is connected and since when.

## Connecting

Intervals.icu grants access through OAuth, as its forum post [Intervals.icu OAuth support](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759) describes.
TrainWise asks to read Activities, wellness and settings, and to write only the calendar: `ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ,CALENDAR:WRITE`.
The calendar is where it puts planned Workouts, as [Sending Workouts to the watch](#sending-workouts-to-the-watch) describes; `CALENDAR:WRITE` implies reading it, and nothing else of the Athlete's is ever changed.
A Connection made before TrainWise asked for the calendar keeps the scope it was granted, so its Athlete must connect again before any Workout is sent; the stored `scope` says which.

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

- **The return.** Intervals.icu sends the browser back to the API, at an https address it can register, and the API hands the code and state on to the app's own link.
  On iOS the sign-in sheet, `ASWebAuthenticationSession`, catches that link and closes.
  Only `code`, `state` and `error` pass, so the return cannot send the browser anywhere else.
- **The exchange.** The app hands the code to the API with its Clerk session, and the API exchanges it on the server, with the client secret and the PKCE verifier, so neither reaches the phone.
  A code from the app alone is worth nothing.
- **The state.** It carries the Athlete's ID, the PKCE verifier and when the approval started, sealed with the Worker's key, so the API keeps nothing between the two requests.
  It is accepted only from the same Athlete within 10 minutes; anything else is answered `expired`.
- **Retries.** Intervals.icu takes each code once, so a retried `PUT` whose first answer was lost finds the Connection the first one made and answers connected again.
- **Connecting again** replaces the Connection, as Intervals.icu replaces its token on each new approval.
  Connecting to another Intervals.icu account removes every Activity the old one sent, in the same transaction, so the phone's next Update removes them too, and the new account's Import brings its own; its [wellness](#wellness) goes the same way.
  Each Activity keeps which account sent it, so this holds when the Athlete disconnected in between too, while connecting the same account again keeps them.
  An Activity stored before it kept its account is marked as the Connection's when that Connection is disconnected or replaced, the last moment TrainWise knows which account it was.

## Importing history

Right after connecting, an Athlete sees their past training arrive: the Import brings in every Activity Intervals.icu holds for them, history included, so the app never opens empty.
It runs once per Connection, in the background, and stores each Activity once, however often it runs.

```mermaid
sequenceDiagram
  participant API
  participant Jobs as jobs Worker
  participant WF as HistoryImport Workflow
  participant Budget as IntervalsBudget
  participant ICU as Intervals.icu
  API->>API: saves the Connection, starts the Import and records "intervals connected", in one transaction
  API-->>Jobs: relay, after commit
  Jobs->>WF: starts the instance named after the Connection
  loop one step per page, newest first
    WF->>Budget: reserve a time for one request
    WF->>WF: sleeps until that time
    WF->>ICU: GET /api/v1/athlete/{id}/activities
    WF->>WF: stores the page through training, and moves the progress on
  end
```

- **Starting.** Connecting saves the Connection, starts the Import's progress at `running` and records an `intervals connected` message, all in the request's transaction, as [Background work](../../../README.md#background-work) describes.
  Its handler starts the `HistoryImport` Workflow on the jobs Worker, with an instance ID made of the Athlete's ID and when they connected, so a second delivery of the message finds the instance already there and a retried `PUT` that finds the Connection already made records nothing.
  Connecting again after a disconnect starts a new Import for the new Connection.
  A Synthetic Athlete has no Intervals.icu account, so connecting one starts nothing, and the Workflow could not act for one anyway, as below.
- **Paging.** Intervals.icu lists Activities between two local times, both included, with `oldest`, `newest` and `limit`, and gives no total.
  Its [API docs](https://intervals.icu/api/v1/docs) say `listActivities` answers "in desc date order", by the Athlete's local start time, so a trip to another time zone can list an Activity out of UTC order but never out of local order.
  The Import checks every page is newest first by local time, and fails rather than guess where the next page starts if it is not.
  Each page asks for 500, with only the 23 fields TrainWise keeps through `fields`, of the 184 Intervals.icu's API documents for an Activity, among them `total_elevation_gain`, the climb, `device_name`, and `race`, whether the Athlete marked it a race there, which a [Forecast](../planning/README.md#forecasts) sets against their training.
  The seconds in each Zone, `icu_hr_zone_times`, `pace_zone_times` and `icu_zone_times` for power, come with the Zones' ceilings, `icu_hr_zones`, `pace_zones` and `icu_power_zones`, and `lthr`, which the heart-rate ceilings are a share of, so each Zone can be counted easy, steady or hard, as [Time in zones](../training/README.md#time-in-zones) describes.
  An Athlete who trained twice a day for 5 years has about 3,650 Activities, so 8 requests.
  The next page ends at the earliest local start on the one before and skips the Activities already seen at that very time, so nothing is lost when two start together.
  A page shorter than 500 is the last.
- **Strava stubs.** Intervals.icu's API answers an Activity it got from Strava with an empty stub, which carries `source: "STRAVA"` or a `_note`, with no time or data.
  The Import skips each stub by those marks, never by what is missing, and pages on from the earliest time among the rest.
  A full page with no usable time at all fails the Import, since it could not tell where to go on.
- **Once each.** Each Activity is stored through [`training`](../training/README.md)'s `recordActivitiesFrom`, under its Intervals.icu ID, which a unique index keeps to one copy per Athlete.
  Fetching a page again, or importing again after a reconnect, adds nothing; the progress counts every Activity the Import brought in, new or already there.
  An Activity whose type TrainWise has no Sport for yet, such as a swim, is skipped.
- **Retries.** Each page is a Workflow step, retried on its own up to 8 times, 15 seconds apart and doubling, so a page that fails is asked for again and the pages before it never are.
  Once a page has run out of retries, the progress says `failed` rather than running for ever, and the Workflow reports the error to Sentry.
  A token Intervals.icu no longer accepts, such as after the Athlete removed TrainWise there, also ends it as `failed`, and marks the Connection [lost](#a-lost-connection).
  A 429 is no failure: the page waits and tries again, up to `TRIES_PER_PAGE`, 10, after which the Import fails rather than wait for ever.
- **Stalled.** An Import whose progress has not moved for 2 hours, such as one whose Workflow was lost, is marked `failed` by a sweep the jobs Worker runs every hour, with its relay.
  The sweep reads `providers.imports` across athletes as `trainwise_jobs`, which may see only `athlete_id`, `status` and `advanced_at`, and only for real Athletes, then marks each stalled one in its Athlete's own transaction.
- **Progress.** `providers.imports` holds one row per Athlete and Provider: whether it is `running`, `done` or `failed`, how many Activities it has brought in, when the Connection began, when it last moved on in `advanced_at` and when it finished.
  It moves on in the same transaction that stores each page, so the count never runs ahead of the Activities.
  `pages` counts the pages stored, and a page moves the count on only when it is the next one, so a step that is retried after its page was stored never counts it twice.
  The app reads it on every page of an Update, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.
- **Acting for the Athlete.** The jobs Worker's login looks up the Athlete's User as `trainwise_jobs`, which never sees a Synthetic Athlete, then works in that User's transaction as `trainwise_api`, with the same policies a request from them meets, through `asRealAthlete` in [`athletes`](../athletes/README.md).
- **Wellness.** Once the last page is in, the Import asks for the Athlete's [wellness](#wellness) history, as a `sync wellness` message, so its one request never holds the Activities back.
- **Disconnecting.** Each page's transaction holds the Connection with `FOR SHARE` from before it opens the token until the page is stored, so a disconnect waits for at most one page, and the token is never sent once the disconnect commits.
  The next page finds no Connection, or a newer one, and stops without sending anything.
  A disconnect deletes the Import's progress with the Connection, so the app stops showing it; Activities already brought in stay.

The page's transaction stays open for the one request it sends, at most 10 seconds, which [Disconnecting](#disconnecting) avoids for its own call; holding it is what lets a disconnect wait for that page.

### The request budget

Intervals.icu limits the requests one app sends, across all its Athletes, according to its [API terms](https://www.intervals.icu/api-terms/):

| Window               | Intervals.icu's limit                                        | What the Import keeps to     |
| -------------------- | ------------------------------------------------------------ | ---------------------------- |
| A day                | 100 per Athlete connected, at least 5,000 and at most 50,000 | 4,000, in a rolling 24 hours |
| A rolling 15 minutes | An eighth of the daily limit, at least 2,500                 | 2,000                        |
| A second             | About 10 from one address                                    | 5                            |

Every Import, every Sync of Activities and every Sync of Thresholds asks one Durable Object, `IntervalsBudget`, for a time to send each request, so the limits hold however many run at once.
It reserves the earliest time that fits every window, at least a fifth of a second after the last one it gave, so Imports that ask together each get their own time and never ask twice.
The Workflow sleeps until that time once, then sends.
The budget keeps only a count per minute for the last quarter hour and per quarter hour for the last day, so it stays small whatever the traffic, and it counts a minute or quarter in full while any of it is inside the window, so it never lets through too many.
The daily figure assumes the smallest allowance, 5,000, and leaves 1,000 for the requests that do not ask the budget, such as connecting and disconnecting in the API.
A Workflow's own timer, not a held request, does the waiting, so a waiting Import costs nothing.

When Intervals.icu still answers 429, the Import waits as long as its `Retry-After` says, a minute when it says nothing, and tells the budget, which holds every other Import back as long.
One Athlete's Import takes about a request per 500 Activities, so the daily figure allows hundreds of Imports a day.

[Measuring](#measuring-activities), and the Import's history of [wellness](#wellness), ask through a lane of their own, the background lane, since nobody waits on them, while an Athlete waits on an Import, a Sync or a Delivery:

- **Last in line.** A background request is given a time only after every request already reserved for the work an Athlete waits on, and that work never counts a background request when it spaces its own, so measuring never pushes an Import's page later.
- **Its own pace.** The background lane sends at most 2 a second, on top of the 5, so the two together stay well under Intervals.icu's 10.
- **A share of the day.** It takes at most 1,000 of the 4,000 in any rolling 24 hours, so at least 3,000 stay for the work an Athlete waits on, whatever measuring has left to do.
  A measuring message writes only once all its requests are answered, so it starts only when the share has room for all 12 of them; otherwise it waits in the queue until enough of the share is a day old, then carries on where it stopped.

Both lanes count in the same quarter-hour and day windows, so together they never pass the limits above.
The jobs Worker's `INTERVALS_PACE_FACTOR`, 1 deployed and locally, multiplies both lanes' pace per second.
An integration spec against the fake Intervals.icu may raise it with the `intervalsPaceFactor` setting of `startTestEnvironment`, rather than wait out a pace the fake never asks for.

The budget is per environment: Intervals.icu counts requests per OAuth client, so staging and production need separate OAuth clients, or they share one budget without either knowing.

## Disconnecting

`DELETE /v1/providers/intervals` first deletes TrainWise's events still to come from the Athlete's calendar, best effort, as [Sending Workouts to the watch](#sending-workouts-to-the-watch) describes, then deletes the Connection, the Import's progress and the Deliveries, then revokes the token at Intervals.icu with `DELETE /api/v1/disconnect-app`, which also stops its webhooks for the Athlete, and answers `not connected`.
The delete commits first, so a slow Intervals.icu never holds a database transaction open.
If Intervals.icu does not answer, or the token does not open, such as one sealed before `PROVIDER_TOKEN_KEY` changed, the Connection is deleted all the same and the API logs `intervals revocation skipped` with the reason: TrainWise held the only copy of the token, so nobody can use it once it is gone.

## Erasing an account

Before an Athlete's account is erased, `revokeIntervalsBeforeErasure` deletes TrainWise's events still to come from their calendar, then revokes their token at Intervals.icu, as [erasing an account](../../erasure/README.md) describes; `providersEraser` then deletes the Connection and the Import's progress with everything else.
Unlike a disconnect, it revokes first and deletes after, since nothing could revoke the token once it is gone.
It runs in the jobs Worker, which holds `IntervalsBudget`, and reserves its time there like every Import and Sync.
A token Intervals.icu refuses counts as revoked, and one that does not open stops nothing, for the deletion as for revoking; if Intervals.icu does not answer either request, a run is sending, or the budget would make the Athlete wait more than 5 seconds, nothing is erased yet and the Athlete tries again, so the retry deletes what is left and still has the token to do it with.
Revoking needs no OAuth client, so the jobs Worker still holds neither the client ID nor its secret.

## Sealing tokens

A token is sealed with AES-256-GCM, with a key derived by HKDF from the Worker's `PROVIDER_TOKEN_KEY`, and bound to the Athlete's ID, so a sealed token copied into another Athlete's row does not open.
The state gets its own key derived from the same secret, so a sealed token can never pass as a state.
A sealed value starts `v1.`, so a later key can be told apart from this one.

Deployed, Alchemy makes the key once and keeps it, encrypted, in its record of what is deployed; replacing it means every Athlete connects again.
No log line, Sentry event or response carries a token: log lines take only the fields `LogEntry` names, `scrubEvent` keeps only an allowlist, and `no-token-leaks.spec.ts` checks both while saving, revoking and a Sync of Thresholds fail.
The token leaves the Worker only in the `Authorization` header of a request to Intervals.icu or Hevy, and a Hevy refresh token only in the body of a request to Hevy's token endpoint.

## Thresholds and Zones

TrainWise copies the Athlete's Thresholds and Zones from Intervals.icu, so the Athlete Profile, which [`athletes`](../athletes/README.md#thresholds-and-zones) owns, always shows what the Athlete set there.
This context fetches them and turns Intervals.icu's shape into the Athlete Profile's; `athletes` stores them and is the only place they change.

They come from `GET /api/v1/athlete/{id}`, which answers Intervals.icu's `WithSportSettings`, as its [OpenAPI document](https://intervals.icu/api/v1/docs) describes: the resting heart rate, `icu_resting_hr`, the Athlete's weight in kilograms, `icu_weight`, whatever unit they read it in there, and a `sportSettings` entry per group of activity types.
Running is the entry whose `types` include `Run`, and cycling the one that includes `Ride`; any other sport is left out.
Of each, TrainWise keeps `threshold_pace`, in metres per second, `ftp`, `lthr`, `max_hr`, `updated`, and the Zone ceilings and names in `pace_zones`, `power_zones` and `hr_zones`.
A value of zero or less, which is how Intervals.icu says it was never set, is kept as none.

`syncThresholds` reads them with the Athlete's own token and hands the whole set to `athletes` to mirror.
If Intervals.icu does not answer, refuses the token, or the Athlete has disconnected, it changes nothing, so a failure never leaves TrainWise with Thresholds Intervals.icu does not hold.
A refused token marks the Connection [lost](#a-lost-connection).

A Sync runs from a `sync thresholds` message, in three cases:

- **Connecting.** `PUT /v1/providers/intervals` records one in the transaction that saves the Connection, so the Thresholds follow within seconds.
  A retried request records another, which only copies the same Thresholds twice.
- **Every night.** The `NightlyRun` Workflow records one for every real Athlete connected to Intervals.icu, as [The nightly run](../../../README.md#the-nightly-run) describes.
- **When Intervals.icu says they changed.** The `SPORT_SETTINGS_UPDATED` [webhook](#webhooks) records the same message for each Athlete holding the account it names.

The message carries only the Athlete's ID.
Its handler reads the token as the Athlete through `asRealAthlete`, in one short transaction, so a Synthetic Athlete is never asked about and nothing is fetched or written for one.
It reserves a time with the same `IntervalsBudget` every Import asks, waits for it if that is a few seconds away, and otherwise leaves the wait to the queue.
It asks Intervals.icu with no transaction open, so a slow answer holds no connection, then writes through `asRealAthlete` again, where `mirrorThresholds` takes `trainwise_mirror`, and only then marks the message handled; copying twice writes the same rows.
If Intervals.icu answers 429, the handler tells the budget to hold every request back as long, as an Import does, and throws `RetryLater`; for that, a 5xx or no answer, the queue tries again after the `Retry-After` it gave, or a growing delay, as [When a message keeps failing](../../../README.md#when-a-message-keeps-failing) describes.

## Webhooks

A run or ride reaches TrainWise within a minute or so of the watch syncing it to Intervals.icu, because Intervals.icu tells TrainWise about it: it sends a webhook, a POST to `https://api.trainwise.dev/providers/intervals/webhook`, for each event the app's management page has ticked.
Its body is a list of `events`, each naming the Intervals.icu Athlete in `athlete_id`, the event in `type`, when it happened in `timestamp`, and for an Activity event the Activity in `activity`, as the forum's [API Integration Cookbook](https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090) shows.
Intervals.icu sends no webhook for an Activity it got from Strava, which its API lists only as a stub anyway.

```mermaid
sequenceDiagram
  participant ICU as Intervals.icu
  participant API
  participant Jobs as jobs Worker
  participant Budget as IntervalsBudget
  ICU->>API: POST /providers/intervals/webhook, with the secret in its body
  API->>API: compares it with INTERVALS_WEBHOOK_SECRET, in constant time
  API->>Jobs: receive(events), through the WEBHOOKS service binding
  Jobs->>Jobs: finds every real Athlete holding the account, and records a message each
  Jobs-->>API: recorded
  API-->>ICU: 200
  Jobs->>Jobs: relays, and the queue hands each message over
  Jobs->>Budget: reserve a time for one request
  Jobs->>ICU: GET /api/v1/activity/{id}, with the Athlete's own token
  Jobs->>Jobs: stores, replaces or removes the Activity, as the Athlete
```

- **Who sent it.** Intervals.icu signs nothing: the app's management page holds a webhook secret, a value TrainWise chooses, which Intervals.icu sends as `secret` in the JSON body of every webhook, as the [API Integration Cookbook](https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090) shows.
  An `Authorization` header with the same value is taken too, since the page also offers one, though no webhook has been seen to carry it.
  The API compares it with the Worker secret `INTERVALS_WEBHOOK_SECRET` after hashing both, byte by byte without stopping at the first difference, so the time it takes never says how much of a guess was right, and refuses anything else with a 401.
  With the secret unset, every webhook is refused.
- **Who it is about.** A webhook is never trusted for who it is about.
  Its `athlete_id` only says which Intervals.icu account to look up in TrainWise's own Connections, as `trainwise_jobs`, which sees only real Athletes; one account may be connected to several Athletes, and each gets its own message.
  Each message carries only IDs, and for an Activity the event's `timestamp` as `happenedAt`, so how long it took to arrive can be [measured](../../../README.md#service-level-objectives); the event's own Activity data is never kept.
- **Answering fast.** The API only checks the header and hands the events to the jobs Worker, in groups of at most 500 so a long webhook is never refused, which records the messages and answers; Intervals.icu gets its 200 once they are committed, and a failure in between gets a 5xx, which Intervals.icu sends again with a growing delay.
  The API cannot look across Athletes itself, since its login holds only `trainwise_api`, so it reaches the jobs Worker through a service binding, `WEBHOOKS`, to its `IntervalsWebhooks` entrypoint.
- **While the database wakes.** A webhook after 5 quiet minutes is often the query that wakes Neon's compute, which can take longer than Intervals.icu waits: in the week to 15 December, 7 of the 63 webhooks were hung up on after 1.3 to 2.0 seconds, each after at least 10 idle minutes, and none was recorded until Intervals.icu sent it again a second or two later.
  So the API keeps recording after Intervals.icu hangs up, through `waitUntil`, which Cloudflare lets run for 30 seconds more.
  And as the [hourly relay](../../../README.md#relaying-it-to-the-queue) does, it hands the events to the jobs Worker once more if the first try fails, as when Hyperdrive gives up on reaching the compute after 15 seconds, after a `webhook not recorded, trying again` log line and a warning in Sentry; the repeat records nothing twice, since each message's ID comes from its event.
- **Once each.** A message's ID is made from the Athlete, the event's type, its Activity and its `timestamp`, so Intervals.icu sending the same event again records nothing new, while a later change to the same Activity, with its own time, does.
  An event without a `timestamp` gets its ID from every field it came with instead.
- **What each event does.**
  `ACTIVITY_UPLOADED`, `ACTIVITY_UPDATED`, `ACTIVITY_ANALYZED` and `ACTIVITY_DELETED` record `sync activity`, `SPORT_SETTINGS_UPDATED` records `sync thresholds`, as [Thresholds and Zones](#thresholds-and-zones) describes, `WELLNESS_UPDATED`, a name assumed until one is seen, records `sync wellness`, as [Wellness](#wellness) describes, and `APP_SCOPE_CHANGED` records `check intervals access`, as [A lost Connection](#a-lost-connection) describes.
  Any other type is answered and ignored.
- **At the edge.** The path is served without a session, and left out of the edge's rate limit by IP, since Intervals.icu may send many webhooks from one address, as [At the edge](../../../README.md#at-the-edge) describes.
- **Checking the settings.** When webhooks stop arriving, as [Noticing silent webhooks](#noticing-silent-webhooks) reports, open your Intervals.icu settings, find TrainWise under your apps, and open Manage App.
  The Webhook URL must be `https://api.trainwise.dev/providers/intervals/webhook`, the webhook secret must match the `INTERVALS_WEBHOOK_SECRET` the API was deployed with, and the six types [`first_deploy.md`](../../../first_deploy.md#5-intervalsicu-the-oauth-app) lists must be ticked.
  A 401 in the API's logs for the webhook path means the header differs; no request at all means the URL or the ticks are wrong, or Intervals.icu is not sending.

### Syncing Activities

`sync activity` brings the one Activity it names up to date, through `syncIntervalsActivity`.
Whatever the event said, it asks Intervals.icu for the Activity again with the Athlete's own token, so an upload, a rename, a corrected type, a recalculated load and a deletion are all the same work.
It asks with `?intervals=true`, so the same request brings the parts Intervals.icu told apart, such as each repeat, which [matching](../training/README.md#matching-activities-to-workouts) compares step by step; a list of Activities never carries them, so storing one from a list keeps the intervals already stored.
If Intervals.icu has it, it is stored, or replaces the one stored, through [`training`](../training/README.md); if Intervals.icu answers 404, or it is one TrainWise cannot keep, such as a type changed to a swim, it is removed, and the phone's next Update says so.
A 403 says the token works but this one Activity is not the Athlete's to read, so it is skipped and the Connection kept.
It never brings back an Activity a webhook handled meanwhile removed: it notes the Athlete's place in the Update before asking, and stores nothing removed after it.

A watch upload sets off a burst of webhooks about one Activity, uploaded, analysed and updated, and each would cost a request from the budget all Athletes share.
So a `sync activity` message with a later one about the same Activity, still to be handled or already handled, does nothing: the later one asks Intervals.icu after every event before it, and the last of a burst asks once.
That holds even for one handled already, since this one's event reached Intervals.icu before this message was recorded, unlike a message recorded with a change of TrainWise's own, which a later message covers only while it still waits.

It runs as `sync thresholds` does: it reads the token as the Athlete through `asRealAthlete` in a short transaction, reserves a time with `IntervalsBudget`, asks Intervals.icu with no transaction open, and writes in a second short transaction as the Athlete.
That transaction holds the Connection with `FOR SHARE` and writes only if it is still the one the request was sent for, so a reconnect to another account in between changes nothing.
A 429, a 5xx or no answer throws `RetryLater`, and the queue tries again later.

### The nightly catch-up

A webhook can be missed, such as one Intervals.icu gave up sending while TrainWise was down.
So the `NightlyRun` Workflow also records a `catch up activities` message for every real Athlete whose Connection still works, one each, with an ID made from the Athlete and the night's date, as it does for Thresholds.
Its handler lists the Athlete's Activities of the last 14 days at Intervals.icu, in one request through the budget, and stores them; an Activity unchanged since it was stored keeps its place, so the phone is sent only what changed.
One TrainWise cannot keep, such as a type changed to a swim, is removed, as a webhook does.
It also gives a place in the Update to any row a Worker on older code wrote without one.
It does not look for deletions: a missed `ACTIVITY_DELETED` leaves the Activity until a later webhook names it.

#### Noticing silent webhooks

The catch-up hides a webhook outage from the Athlete only partly: a ride arrives up to a day late, and nothing in TrainWise fails, so nothing reports it.
So the catch-up also counts the Activities it listed that a webhook should already have announced, through `missedByWebhooks`: those Intervals.icu got, by their `created` time, after the last webhook about any Athlete's Activity and after the Connection was made, and more than 3 hours before the catch-up, so a webhook Intervals.icu is still retrying does not count.
The last webhook is the newest `sync activity` message the outbox keeps, since only a webhook records one.
It looks back 2 days at most, well inside the 14 days the outbox keeps those messages, so a last webhook forgotten after a quiet spell never makes an old Activity look missed; each night only needs to judge what arrived since the night before.
Since the last webhook is anyone's, this notices webhooks stopping for the whole app, such as a changed Webhook URL; one Athlete's missed webhook goes unnoticed while others still arrive.
An Athlete who did not train has nothing new to count, and an Activity from Strava never counts, since Intervals.icu sends no webhook for one.

The check never fails the catch-up: if the last webhook cannot be read, the jobs Worker logs `missed webhooks not checked` and the Activities are still stored, and a `created` in a shape TrainWise does not know only leaves that Activity out of the count.
When the count is above zero, the jobs Worker logs `activities missed by webhooks` with the count, and reports an `IntervalsWebhooksSilent` error to Sentry, from the route `nightly catch-up`, once per Athlete and night.
Sentry gathers every report into one issue, whose alert reaches a person by email, as [`first_deploy.md`](../../../first_deploy.md#8-sentry) describes.
An Activity uploaded long after it was recorded, such as from a watch that synced days later, is judged by when Intervals.icu got it, so it counts only if its own webhook never came.

### Measuring Activities

The app's Progress tab shows a run's pace at a heart rate and a ride's best 20-minute power, the bests each run's and ride's [Best Efforts](../../../../GLOSSARY.md#training), and an Activity its climb and the device that recorded it, none of which a list of Activities carries in full.
So once an Activity is stored, a `measure activities` message works them out from what Intervals.icu recorded, through `measureIntervalsActivities`, for the newest of the Athlete's Activities still waiting, up to 100 at a time:

- **Climb and device.** One list of the days those Activities span, with `total_elevation_gain` and `device_name`, as the Import asks for.
- **Power curve.** One request to `GET /api/v1/athlete/{id}/activity-power-curves.json`, with `secs=5,60,300,1200,3600` and `type=Ride`, which answers each ride of those days at once, as Intervals.icu's [OpenAPI document](https://intervals.icu/api/v1/docs) describes it, so a whole history of rides costs a request per hundred.
  Each ride keeps the most power it held for each of those durations it lasted, and its best 20-minute power is the point at 1200 seconds.
- **Best Efforts.** One request to `GET /api/v1/athlete/{id}/activity-pace-curves.json`, with `oldest`, `newest`, `distances=400,1000,5000,10000,21097.5,42195` and `type=Run`, the same for runs, over the days of the batch's runs.
  Intervals.icu refuses it without `oldest` or `newest`, with a 422, as calls by hand showed, and both are days, so `newest` is the day after the last run's, in case a day is read as its midnight.
  Unlike a run's streams, it is asked for runs of any age, so last year's bests are known too.
  Each run keeps its fastest time over each of those distances it covered, anywhere inside it.
  The document gives this request no answer's shape, so TrainWise reads the one a real answer had: `{ distances, gap, curves: [{ id, start_date_local, weight, secs }] }`, where each run's `secs` holds its best time for each distance it covered, in the order asked, and stops at the first it did not, so a 3 km run has two and a walk none.
  An answer in another shape is logged as `pace curves unread`, a refusal as `pace curves refused`, and a failure, such as a 5xx or a timeout, as `pace curves unavailable`; each stores the rest while each run keeps the Best Efforts it had, so a wrong guess never stalls measuring or loses the Connection, and only a wait for the budget holds the whole message back.
  A run that had none waits to be measured again, counted in `pace_tries`, so the next measuring, at least the nightly one, asks once more and a passing outage never leaves a year of bests unmeasured; after `PACE_TRIES`, 3, it keeps an empty list and `pace curves given up` is logged, so a run Intervals.icu always refuses never holds bests back for good.
- **None, or not yet.** A run measured with no Best Efforts, such as a walk, and a ride measured without a power meter keep an empty list, while one not measured yet, or whose pace curves failed, keeps null, so the phone can tell a year it has measured in full from one still filling in before it calls a best new.
- **Pace at each heart rate.** A run's own streams, `GET /api/v1/activity/{id}/streams.json` with `time`, `heartrate` and `velocity_smooth`, one request a run, for runs with a heart rate from the last 366 days only, since Progress looks back a year at most.
  An older run keeps the pace it was given before, rather than losing it when measured again.
  `paceByHeartRateOf` in `domain/measures.ts` keeps every running sample after the first 10 minutes, when heart rate still lags behind pace, leaves out walking, under 1.5 metres a second, and pauses, and averages the speed in each band 5 beats per minute wide held for at least 2 minutes.
- **Heart-rate drift.** From the same streams, `heartRateDriftOf` works out how far heart rate drifted over a run's second half against its first for the same pace, which the [Training Engine](../../engine/README.md#strong-point-and-limiter) judges durability by: how far the speed per beat of the second half fell below the first's, Friel's aerobic decoupling, as a share such as 0.03.
  It counts the samples pace at a heart rate counts, and a session with either half under 20 minutes has none.
  A ride of at least 90 minutes with heart rate and power, from the last 43 days only, since a Forecast reads drift from the last six weeks, has its streams asked for too, with `watts`, and its drift read by power, coasting left out.
  The migration `remeasure_for_heart_rate_drift` set the runs of at least 50 minutes and the long rides of the 43 days before it waiting again, once, so a Forecast has drift to judge from the day it ships; that is a stream request each.

A message asks for at most 10 runs' or rides' streams, so at most 13 requests, each through the background lane of `IntervalsBudget`, as [the request budget](#the-request-budget) describes, and asks for another message while more wait.
Its messages travel on a queue of their own, `measuring`, so a Sync or a new Import never waits in the queue behind a message that is measuring.
That queue hands over one batch at a time, with `max_concurrency` at 1, since the background lane sends only 2 a second, and several consumers at once would book it further ahead than a message waits.
The `.json` suffix is our reading of the document, which names `{ext}` and says only that `.csv` gives CSV.

- **When.** An Import asks for it once its last page is in, and measuring waits while an Import runs, so the two never share the budget; a Sync of Activities that stored something asks too.
  Every nightly catch-up asks as well, so Activities stored before measuring existed are measured a batch at a time from the first night.
  A later message covers every earlier one waiting, so a burst of webhooks costs one pass.
- **What it costs.** An Athlete with 3,650 Activities over five years and about 250 runs in the last year takes about 37 lists, as many power and as many pace requests, and 250 streams once, then a request or two for each new Activity; that is reasoning from the batch sizes, not a measurement.
  That is about 360 requests, over a third of the background lane's daily share, so a few Athletes connecting on the same day are measured within it, and more carry on the next day.
- **Again.** An Activity Intervals.icu changes, such as one cropped or analysed again, waits to be measured again.
  The migration that began keeping Best Efforts, `remeasure_for_best_efforts`, set every run and ride with power measured before it waiting again, once, at the cost above.
  A run or ride the Workers still live during that deploy measured in between keeps no Best Efforts until Intervals.icu changes it.
  `remeasure_without_best_efforts` then set waiting again, once, every run or ride measured but kept with null, so each gets its empty list; that adds a list request per hundred rides without power, and a pace request per hundred runs that had none.
- **Time in zones.** An Activity measured before TrainWise kept its [time in zones](../training/README.md#time-in-zones) waits too, and takes them from the same list, without its streams or power asked for again; one the list no longer holds is kept with none, so it is not asked about for ever.
  The list reaches a day further each side, since one stored without its local day goes by its UTC day, which can be the next.
  The nightly catch-up and an Import bring them too, and time in zones arriving for the first time leaves what was measured as it is, so the last 14 days are not measured again.
  A history of 3,650 Activities fills in with about 37 lists, a batch of 100 per message; that is reasoning from the batch size, not a measurement.
- **After.** A pass that changed what the phone shows asks for the Athlete's [Forecasts](../planning/README.md#forecasts) again in the same transaction, since they read a run's heart rate and a ride's power.

### Wellness

Readiness needs each morning's sleep, resting heart rate and heart-rate variability, so TrainWise copies them from Intervals.icu, which holds what the Athlete's watch sent it, into [`wellness`](../wellness/README.md).

- **The request.** `GET /api/v1/athlete/{id}/wellness.json`, Intervals.icu's `listWellnessRecords` in its [OpenAPI document](https://intervals.icu/api/v1/docs), answers one record per local day from `oldest` to `newest`, with no limit and no pages.
  It asks only for the six fields TrainWise reads with `fields`, which also leaves out every empty one: `sleepSecs`, `sleepScore`, `sleepQuality`, `restingHR`, `hrv`, which is RMSSD, and `hrvSDNN`.
  Its subjective fields, such as soreness, fatigue, stress and mood, are not read, since the Check-in asks for those only when they matter.
- **The day.** A record's `id` is the Athlete's local date, and Intervals.icu files a night's sleep under the morning it ended, which is the day [`wellness`](../wellness/README.md) keeps it under.
- **The window.** Every request names both `oldest` and `newest`, and what is stored from Intervals.icu for those days, and only those, is made to match what it answered: a corrected value replaces the old one, one it no longer holds is removed, and a repeat changes nothing.
  A day outside the window is never touched, whatever came back.
- **Newest fetch wins.** Each write holds the Athlete's watermark of the newest fetch stored, `wellness.fetches`, `FOR UPDATE`, and a fetch sent before the one already stored writes nothing and asks again, so two reads that cross never leave the older answer in place.
- **When.** A `sync wellness` message carries its window as `oldest/newest`:
  - the Import asks for the last year once its last page is in, and each year whose wellness reaches into its first month asks for the year before, up to ten, so no one answer is large and an Athlete with a year of wellness costs one request;
  - `WELLNESS_UPDATED` asks for the last 14 days, as soon as a watch syncs a night;
  - the phone asking for an Update asks for the last 3 days, at most once an hour and only until today's sleep is in, for an Athlete with sleep from the last 14 days, so a lost webhook still leaves the morning's night in before the Athlete looks at today;
  - the [nightly run](../../../README.md#the-nightly-run) asks for the last 14 days, so a morning the phone never asked about, or a day corrected by hand, is caught by the next night.
    A later message for the same window covers every earlier one still waiting, so a burst costs one request.
- **`WELLNESS_UPDATED`.** Intervals.icu's Manage App page offers a webhook type for wellness, described as "... HRV etc. updated", though neither the [API Integration Cookbook](https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090) nor the OpenAPI document names it, so `WELLNESS_UPDATED` is TrainWise's assumption until a real one is seen.
  The jobs Worker's `webhook received` log line lists each webhook's event types, so the first one shows its name, and `workOf` changes to match if it is called something else.
  The morning read on the Update stays as the fallback, since a webhook can be lost.
- **Acting for the Athlete.** It runs as [a Sync of Activities](#syncing-activities) does, through `askIntervals` and `IntervalsBudget` with no transaction open, and writes in a short transaction as the Athlete that holds the Connection and writes only if it is still the one the request was sent for.
  A 401 marks the Connection [lost](#a-lost-connection), a 403, for a token not granted `WELLNESS:READ`, stores nothing and keeps the Connection, and a 429, a 5xx or no answer throws `RetryLater`.
- **The budget.** Each message is one request: besides webhooks, at most one an hour an Athlete while the morning's sleep is missing, and one a night.
  The Import's history asks through the [background lane](#the-request-budget), since nobody waits on it, and goes to the `measuring` queue, so its wait for the lane never holds a new run back.
  A webhook, the morning read and the nightly run ask through the lane an Athlete waits on, since Readiness reads what they bring.
  The message's `background` says which.
- **Readiness.** A write that changed what is stored works out today's Readiness again in the same transaction, through [`wellness`](../wellness/README.md#readiness), so it is current the moment the night arrives.

### A lost Connection

Once Intervals.icu refuses the Athlete's token, TrainWise can no longer read their training, so it marks the Connection lost in `lost_at`.
A refusal can come from any request: the Import, a Sync of Thresholds, of Activities or of wellness, or the nightly catch-up.
A refusal of one Activity alone could be a fluke, so a Sync of one Activity first reads the Athlete's account once more, through the budget, and marks the Connection lost only if that is refused too; otherwise the queue tries the Activity again later.
`APP_SCOPE_CHANGED` carries no time, so one arriving late, after the Athlete reconnected, must not lose the new Connection: `check intervals access` reads the account once, through the budget, and only a refusal marks it lost.
Nothing calls Intervals.icu for the Athlete again until they connect again, which replaces the Connection and clears it: each job checks before opening the token, and the nightly run leaves a lost Connection out.
Only the Connection the refused request was sent for is marked, so a refusal of an old token never marks a newer Connection lost.
`GET /v1/providers/intervals` answers `lost`, with when, and the app shows it on Home and offers to connect again, while the Athlete keeps the training already brought in.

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
For the [support console](../../console/README.md#the-checks) it exports `connectionStatesOf`, `intervalsImportStatusOf` and `intervalsDeliveriesOf`, which read no token, account or content; a Delivery still `sending` after its lease ran out is answered as `stopped`.
For erasing an account it exports `revokeIntervalsBeforeErasure`, `clearHevyBeforeErasure` and `providersEraser`.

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
