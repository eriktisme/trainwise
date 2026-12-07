# Providers

Where an Athlete's training comes from: it connects TrainWise to their Intervals.icu account, so every Activity their Garmin sends there can reach TrainWise, and lets them disconnect at any time.

A Connection is the Athlete's permission for TrainWise to read their data at a Provider.
It holds the Athlete's ID at Intervals.icu, the access Intervals.icu granted, when they connected, and an access token, sealed so that nobody holding only the database can use it.
The token never leaves the API: the app learns only whether the Athlete is connected and since when.

## Connecting

Intervals.icu grants access through OAuth, as its forum post [Intervals.icu OAuth support](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759) describes.
TrainWise asks for read access only, `ACTIVITY:READ,WELLNESS:READ,SETTINGS:READ`, as the connect screen promises.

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
  Each page asks for 500, with only the 11 fields TrainWise keeps through `fields`, of the 184 Intervals.icu's API documents for an Activity.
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
  A token Intervals.icu no longer accepts, such as after the Athlete removed TrainWise there, also ends it as `failed`.
  A 429 is no failure: the page waits and tries again, up to `TRIES_PER_PAGE`, 10, after which the Import fails rather than wait for ever.
- **Stalled.** An Import whose progress has not moved for 2 hours, such as one whose Workflow was lost, is marked `failed` by a sweep the jobs Worker runs every hour, with its relay.
  The sweep reads `providers.imports` across athletes as `trainwise_jobs`, which may see only `athlete_id`, `status` and `advanced_at`, and only for real Athletes, then marks each stalled one in its Athlete's own transaction.
- **Progress.** `providers.imports` holds one row per Athlete and Provider: whether it is `running`, `done` or `failed`, how many Activities it has brought in, when the Connection began, when it last moved on in `advanced_at` and when it finished.
  It moves on in the same transaction that stores each page, so the count never runs ahead of the Activities.
  `pages` counts the pages stored, and a page moves the count on only when it is the next one, so a step that is retried after its page was stored never counts it twice.
  The app reads it on every page of an Update, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.
- **Acting for the Athlete.** The jobs Worker's login looks up the Athlete's User as `trainwise_jobs`, which never sees a Synthetic Athlete, then works in that User's transaction as `trainwise_api`, with the same policies a request from them meets, through `asRealAthlete` in [`athletes`](../athletes/README.md).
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

Every Import and every Sync of Thresholds asks one Durable Object, `IntervalsBudget`, for a time to send each request, so the limits hold however many run at once.
It reserves the earliest time that fits every window, at least a fifth of a second after the last one it gave, so Imports that ask together each get their own time and never ask twice.
The Workflow sleeps until that time once, then sends.
The budget keeps only a count per minute for the last quarter hour and per quarter hour for the last day, so it stays small whatever the traffic, and it counts a minute or quarter in full while any of it is inside the window, so it never lets through too many.
The daily figure assumes the smallest allowance, 5,000, and leaves 1,000 for the requests that do not ask the budget, such as connecting and disconnecting in the API.
A Workflow's own timer, not a held request, does the waiting, so a waiting Import costs nothing.

When Intervals.icu still answers 429, the Import waits as long as its `Retry-After` says, a minute when it says nothing, and tells the budget, which holds every other Import back as long.
One Athlete's Import takes about a request per 500 Activities, so the daily figure allows hundreds of Imports a day.

The budget is per environment: Intervals.icu counts requests per OAuth client, so staging and production need separate OAuth clients, or they share one budget without either knowing.

## Disconnecting

`DELETE /v1/providers/intervals` deletes the Connection, and the Import's progress, then revokes the token at Intervals.icu with `DELETE /api/v1/disconnect-app`, which also stops its webhooks for the Athlete, and answers `not connected`.
The delete commits first, so a slow Intervals.icu never holds a database transaction open.
If Intervals.icu does not answer, or the token does not open, such as one sealed before `PROVIDER_TOKEN_KEY` changed, the Connection is deleted all the same and the API logs `intervals revocation skipped` with the reason: TrainWise held the only copy of the token, so nobody can use it once it is gone.

## Sealing tokens

A token is sealed with AES-256-GCM, with a key derived by HKDF from the Worker's `PROVIDER_TOKEN_KEY`, and bound to the Athlete's ID, so a sealed token copied into another Athlete's row does not open.
The state gets its own key derived from the same secret, so a sealed token can never pass as a state.
A sealed value starts `v1.`, so a later key can be told apart from this one.

Deployed, Alchemy makes the key once and keeps it, encrypted, in its record of what is deployed; replacing it means every Athlete connects again.
No log line, Sentry event or response carries a token: log lines take only the fields `LogEntry` names, `scrubEvent` keeps only an allowlist, and `no-token-leaks.spec.ts` checks both while saving, revoking and a Sync of Thresholds fail.
The token leaves the Worker only in the `Authorization` header of a request to Intervals.icu.

## Thresholds and Zones

TrainWise copies the Athlete's Thresholds and Zones from Intervals.icu, so the Athlete Profile, which [`athletes`](../athletes/README.md#thresholds-and-zones) owns, always shows what the Athlete set there.
This context fetches them and turns Intervals.icu's shape into the Athlete Profile's; `athletes` stores them and is the only place they change.

They come from `GET /api/v1/athlete/{id}`, which answers Intervals.icu's `WithSportSettings`, as its [OpenAPI document](https://intervals.icu/api/v1/docs) describes: the resting heart rate, `icu_resting_hr`, and a `sportSettings` entry per group of activity types.
Running is the entry whose `types` include `Run`, and cycling the one that includes `Ride`; any other sport is left out.
Of each, TrainWise keeps `threshold_pace`, in metres per second, `ftp`, `lthr`, `max_hr`, `updated`, and the Zone ceilings and names in `pace_zones`, `power_zones` and `hr_zones`.
A value of zero or less, which is how Intervals.icu says it was never set, is kept as none.

`syncThresholds` reads them with the Athlete's own token and hands the whole set to `athletes` to mirror.
If Intervals.icu does not answer, refuses the token, or the Athlete has disconnected, it changes nothing, so a failure never leaves TrainWise with Thresholds Intervals.icu does not hold.

A Sync runs from a `sync thresholds` message, in three cases:

- **Connecting.** `PUT /v1/providers/intervals` records one in the transaction that saves the Connection, so the Thresholds follow within seconds.
  A retried request records another, which only copies the same Thresholds twice.
- **Every night.** The `NightlyRun` Workflow records one for every real Athlete connected to Intervals.icu, as [The nightly run](../../../README.md#the-nightly-run) describes.
- **When Intervals.icu says they changed.** #16 adds the `SPORT_SETTINGS_UPDATED` webhook, which only needs to record the same message for each Athlete it names.

The message carries only the Athlete's ID.
Its handler reads the token as the Athlete through `asRealAthlete`, in one short transaction, so a Synthetic Athlete is never asked about and nothing is fetched or written for one.
It reserves a time with the same `IntervalsBudget` every Import asks, waits for it if that is a few seconds away, and otherwise leaves the wait to the queue.
It asks Intervals.icu with no transaction open, so a slow answer holds no connection, then writes through `asRealAthlete` again, where `mirrorThresholds` takes `trainwise_mirror`, and only then marks the message handled; copying twice writes the same rows.
If Intervals.icu answers 429, the handler tells the budget to hold every request back as long, as an Import does, and throws `RetryLater`; for that, a 5xx or no answer, the queue tries again after the `Retry-After` it gave, or a growing delay, as [When a message keeps failing](../../../README.md#when-a-message-keeps-failing) describes.

## Background jobs

The Import and every later Sync need the token from a background job.
A job that works for one Athlete runs in that Athlete's scope, as a request does, and reads the token through this context.
`trainwise_jobs`, the role for queries across athletes, may read only `athlete_id` and `provider` of `providers.connections`, so the nightly run can find who is connected, and on `providers.imports` only `athlete_id`, `status` and `advanced_at` of real Athletes, for the [stalled sweep](#importing-history).
That keeps every Athlete's tokens out of reach of a query that looks across athletes.
If a Sync ever needs to find the Athletes a webhook names, by their Intervals.icu ID, the narrowest grant adds `provider_athlete_id`, never the token.

## Tables

`providers.connections`, one row per Athlete and Provider, in the context's own `providers` schema, and `providers.imports`, the progress of each Connection's Import, also one row per Athlete and Provider.
Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
One Intervals.icu account may be connected to several Athletes, so `provider_athlete_id` is not unique, and a webhook that names it reaches every Athlete connected to that account.
The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on both, each with its own policy on `athletes.current_athlete_id()`.
`trainwise_jobs` reads three columns of `providers.imports`, as [Background jobs](#background-jobs) says.

## Entry points

`index.ts` exports `startConnectingIntervals`, `finishConnectingIntervals`, `disconnectIntervals`, `intervalsConnectionOf`, which answers the Connection without its token, and `appReturnUrl`, for the return.
For the Import it exports `importIntervalsHistory`, which the jobs Worker's Workflow runs, `intervalsImportOf`, its progress, `reserveRequest` and `pauseBudget` with `INTERVALS_LIMITS`, which the `IntervalsBudget` Durable Object keeps its budget with, and `failStalledImports`, the hourly sweep.
For the Sync of Thresholds it exports `syncIntervalsThresholds` and `athletesConnectedToIntervals`.

## Testing

Nothing here ever calls the real Intervals.icu.
`tests/fake-intervals` is a stand-in for its OAuth endpoints, with a consent page, single-use codes, PKCE checks and revocation, and for its list of Activities, in the same shape, holding 400 made-up Activities by default.
A test sets how many it holds, with Strava stubs and a trip to another time zone if it asks, fails the next requests with a status such as 429, or holds one until it lets it go, through its `/_fake` paths; `POST /_fake/activities/pace` with `{"ms": 2000}` slows every page, to watch progress on a phone.
The Import's unit specs run it in memory, with steps that keep and retry results as a Workflow does.
It also answers the athlete and sport-settings endpoints, with Intervals.icu's default seven Zones; changing a sport's settings there, with `PUT /api/v1/athlete/{id}/sport-settings/{id}` as Intervals.icu's own app does, is how a spec changes a Threshold at Intervals.icu.
The unit specs reach it in memory; the integration specs and the local environment run it as a Worker, as [Intervals.icu](../../../README.md#intervalsicu) describes.
