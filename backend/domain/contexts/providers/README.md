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

## Disconnecting

`DELETE /v1/providers/intervals` deletes the Connection, then revokes the token at Intervals.icu with `DELETE /api/v1/disconnect-app`, which also stops its webhooks for the Athlete, and answers `not connected`.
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
A job that works for one Athlete runs in that Athlete's scope, as a request does, and reads the token through this context, so `trainwise_jobs`, the role for queries across athletes, holds nothing on `providers.connections`.
That keeps every Athlete's tokens out of reach of a query that looks across athletes.
If a Sync ever needs to find the Athletes a webhook names, by their Intervals.icu ID, the narrowest grant is `SELECT` on `athlete_id` and `provider_athlete_id` alone, never on the token.

## Tables

`providers.connections`, one row per Athlete and Provider, in the context's own `providers` schema.
Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
One Intervals.icu account may be connected to several Athletes, so `provider_athlete_id` is not unique, and a webhook that names it reaches every Athlete connected to that account.
The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on it, each with its own policy on `athletes.current_athlete_id()`.

## Entry points

`index.ts` exports `startConnectingIntervals`, `finishConnectingIntervals`, `disconnectIntervals`, `intervalsConnectionOf`, which answers the Connection without its token, and `appReturnUrl`, for the return.

## Testing

Nothing here ever calls the real Intervals.icu.
`tests/fake-intervals` is a stand-in for its OAuth endpoints, with a consent page, single-use codes, PKCE checks and revocation.
The unit specs reach it in memory; the integration specs and the local environment run it as a Worker, as [Intervals.icu](../../../README.md#intervalsicu) describes.
