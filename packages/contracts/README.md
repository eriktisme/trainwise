# @repo/contracts

The shapes of what the TrainWise app and the API say to each other, written once so the two cannot disagree.

Each shape is a [Zod](https://zod.dev) schema.
The API parses what it answers with it, so a response that drifts from the contract fails on the server rather than on a phone.
The app parses what it receives with the same schema, and both get the TypeScript type from it, so a breaking change fails type-check on both sides.

It starts with what `GET /v1/me` answers, and grows one shape at a time as endpoints and sync commands arrive.

## What you will find

- `src/athletes.ts`: `Athlete`, the signed-in person's Athlete, which `GET /v1/me` answers, and whether it is a Synthetic Athlete, so the app can label one.
- `src/index.ts`: everything the package exports.

## Using it

```ts
import { Athlete } from '@repo/contracts'

const athlete = Athlete.parse(await response.json())
```

The schema and its type share a name, so `Athlete` is both the value you parse with and the type you get.

The API imports it today.
The app adds it to its dependencies with the first screen that calls the API.

## Rules

- Times travel as ISO 8601 strings in UTC, since JSON has no date type.
- IDs travel as UUIDs, and a record the app makes gets its ID on the phone, as [`backend/AGENTS.md`](../../backend/AGENTS.md) says.
- Names come from [`GLOSSARY.md`](../../GLOSSARY.md), as everywhere else.
