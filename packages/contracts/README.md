# @repo/contracts

The shapes of what the TrainWise app and the API say to each other, written once so the two cannot disagree.

Each shape is a [Zod](https://zod.dev) schema.
The API parses what it answers with it, so a response that drifts from the contract fails on the server rather than on a phone.
The app parses what it receives with the same schema, and both get the TypeScript type from it, so a breaking change fails type-check on both sides.

It grows one shape at a time as endpoints and sync commands arrive.

## What you will find

- `src/athletes.ts`: `Athlete`, the signed-in person's Athlete, which `GET /v1/me` answers, and whether it is a Synthetic Athlete, so the app can label one.
- `src/activities.ts`: `Activity` and `Sport`, an Activity as the phone keeps it.
- `src/updates.ts`: `UpdatePage`, one page of an Update, what changed for the signed-in Athlete, which `GET /v1/updates` answers.
- `src/providers.ts`: `IntervalsConnection`, whether the Athlete has connected Intervals.icu and since when, and the shapes of connecting: `IntervalsAuthorization`, where the app sends the Athlete to approve, `ConnectIntervals`, what came back, and `IntervalsRefusal`, why it did not connect.
- `src/index.ts`: everything the package exports.

## Updates

The app keeps its own copy of the Athlete's data, so it opens with no signal.
An Update, as [`GLOSSARY.md`](../../GLOSSARY.md) names it, asks the API only for what changed since the last one.

`GET /v1/updates` answers with the first page of everything, and `GET /v1/updates?cursor=<cursor>` with what changed after the page that cursor came from.
Each page lists, per kind of record, the records to add or replace in full, and the IDs of records to remove.
When `hasMore` is true, the app asks again straight away with the page's cursor.

The cursor is opaque to the app, which stores it with the page's records in one transaction.
A phone that loses signal halfway carries on from the last page it stored, so the API must answer a repeated cursor with the same changes or later ones, never fewer.

## Using it

```ts
import { Athlete } from '@repo/contracts'

const athlete = Athlete.parse(await response.json())
```

The schema and its type share a name, so `Athlete` is both the value you parse with and the type you get.

The API and the app both import it.

## Rules

- Times travel as ISO 8601 strings in UTC, since JSON has no date type.
- IDs travel as UUIDs, and a record the app makes gets its ID on the phone, as [`backend/AGENTS.md`](../../backend/AGENTS.md) says.
- Names come from [`GLOSSARY.md`](../../GLOSSARY.md), as everywhere else.
