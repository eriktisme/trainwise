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
    WF->>Budget: may I send one?
    WF->>ICU: GET /api/v1/athlete/{id}/activities
    WF->>WF: stores the page through training, and moves the progress on
  end
```

- **Starting.** Connecting saves the Connection, starts the Import's progress at `running` and records an `intervals connected` message, all in the request's transaction, as [Background work](../../../README.md#background-work) describes.
  Its handler starts the `HistoryImport` Workflow on the jobs Worker, with an instance ID made of the Athlete's ID and when they connected, so a second delivery of the message finds the instance already there and a retried `PUT` that finds the Connection already made records nothing.
  Connecting again after a disconnect starts a new Import for the new Connection.
  A Synthetic Athlete has no Intervals.icu account, so connecting one starts nothing, and the Workflow could not act for one anyway, as below.
- **Paging.** Intervals.icu lists Activities newest first between two local times, both included, with `oldest`, `newest` and `limit`, and gives no total.
  Each page asks for 500, with only the 11 fields TrainWise keeps through `fields`, of the 184 Intervals.icu's API documents for an Activity.
  An Athlete who trained twice a day for 5 years has about 3,650 Activities, so 8 requests.
  The next page ends at the earliest start of the one before and skips the Activities already seen at that very time, so nothing is lost when two start together.
  A page shorter than 500 is the last.
- **Once each.** Each Activity is stored through [`training`](../training/README.md)'s `recordActivitiesFrom`, under its Intervals.icu ID, which a unique index keeps to one copy per Athlete.
  Fetching a page again, or importing again after a reconnect, adds nothing; the progress counts every Activity the Import brought in, new or already there.
  An Activity whose type TrainWise has no Sport for yet, such as a swim, is skipped, as is one Intervals.icu lists without its data, which it does for Activities it got from Strava.
- **Retries.** Each page is a Workflow step, retried on its own up to 8 times, 15 seconds apart and doubling, so a page that fails is asked for again and the pages before it never are.
  Once a page has run out of retries, the progress says `failed` rather than running for ever, and the Workflow reports the error to Sentry.
  A token Intervals.icu no longer accepts, such as after the Athlete removed TrainWise there, also ends it as `failed`.
- **Progress.** `providers.imports` holds one row per Athlete and Provider: whether it is `running`, `done` or `failed`, how many Activities it has brought in, when the Connection began and when it finished.
  It moves on in the same transaction that stores each page, so the count never runs ahead of the Activities.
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

Every Import asks one Durable Object, `IntervalsBudget`, before each request, so the limits hold however many Imports run at once.
It keeps when each request of the last day went out, in its own SQLite, and answers either yes or how long to wait; the Workflow then sleeps that long and asks again.
The daily figure assumes the smallest allowance, 5,000, and leaves 1,000 for the requests that do not ask the budget, such as connecting and disconnecting in the API.
A Workflow's own timer, not a held request, does the waiting, so a waiting Import costs nothing.

When Intervals.icu still answers 429, the Import waits as long as its `Retry-After` says, a minute when it says nothing, and tells the budget, which holds every other Import back as long.
One Athlete's Import takes about a request per 500 Activities, so the daily figure allows hundreds of Imports a day.

## Disconnecting

`DELETE /v1/providers/intervals` deletes the Connection, and the Import's progress, then revokes the token at Intervals.icu with `DELETE /api/v1/disconnect-app`, which also stops its webhooks for the Athlete, and answers `not connected`.
The delete commits first, so a slow Intervals.icu never holds a database transaction open.
If Intervals.icu does not answer, or the token does not open, such as one sealed before `PROVIDER_TOKEN_KEY` changed, the Connection is deleted all the same and the API logs `intervals revocation skipped` with the reason: TrainWise held the only copy of the token, so nobody can use it once it is gone.

## Sealing tokens

A token is sealed with AES-256-GCM, with a key derived by HKDF from the Worker's `PROVIDER_TOKEN_KEY`, and bound to the Athlete's ID, so a sealed token copied into another Athlete's row does not open.
The state gets its own key derived from the same secret, so a sealed token can never pass as a state.
A sealed value starts `v1.`, so a later key can be told apart from this one.

Deployed, Alchemy makes the key once and keeps it, encrypted, in its record of what is deployed; replacing it means every Athlete connects again.
No log line, Sentry event or response carries a token: log lines take only the fields `LogEntry` names, `scrubEvent` keeps only an allowlist, and `no-token-leaks.spec.ts` checks both while saving and revoking fail.

## Background jobs

The Import and every later Sync need the token from a background job.
A job that works for one Athlete runs in that Athlete's scope, as a request does, and reads the token through this context, so `trainwise_jobs`, the role for queries across athletes, holds nothing on `providers.connections` or `providers.imports`.
That keeps every Athlete's tokens out of reach of a query that looks across athletes.
If a Sync ever needs to find the Athletes a webhook names, by their Intervals.icu ID, the narrowest grant is `SELECT` on `athlete_id` and `provider_athlete_id` alone, never on the token.

## Tables

`providers.connections`, one row per Athlete and Provider, in the context's own `providers` schema, and `providers.imports`, the progress of each Connection's Import, also one row per Athlete and Provider.
Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
One Intervals.icu account may be connected to several Athletes, so `provider_athlete_id` is not unique, and a webhook that names it reaches every Athlete connected to that account.
The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on both, each with its own policy on `athletes.current_athlete_id()`.

## Entry points

`index.ts` exports `startConnectingIntervals`, `finishConnectingIntervals`, `disconnectIntervals`, `intervalsConnectionOf`, which answers the Connection without its token, and `appReturnUrl`, for the return.
For the Import it exports `importIntervalsHistory`, which the jobs Worker's Workflow runs, `intervalsImportOf`, its progress, and `decideRequest` with `INTERVALS_LIMITS`, which the `IntervalsBudget` Durable Object decides with.

## Testing

Nothing here ever calls the real Intervals.icu.
`tests/fake-intervals` is a stand-in for its OAuth endpoints, with a consent page, single-use codes, PKCE checks and revocation, and for its list of Activities, in the same shape, holding 400 made-up Activities by default.
A test sets how many it holds, fails the next requests with a status such as 429, or holds one until it lets it go, through its `/_fake` paths; `POST /_fake/activities/pace` with `{"ms": 2000}` slows every page, to watch progress on a phone.
The Import's unit specs run it in memory, with steps that keep and retry results as a Workflow does.
The unit specs reach it in memory; the integration specs and the local environment run it as a Worker, as [Intervals.icu](../../../README.md#intervalsicu) describes.
