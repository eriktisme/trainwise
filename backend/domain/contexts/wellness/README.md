# Wellness

What an Athlete's body says each morning about how they recovered: how long and how well they slept, their resting heart rate and their heart-rate variability (HRV).
TrainWise keeps one summary per day per measure, so Readiness can set this morning against what is usual for the Athlete, as [`PRODUCT.md`](../../../../PRODUCT.md) section 7 asks.
It keeps no raw samples, such as a night's heart-rate trace, and nothing the Athlete says about how they feel, which the Check-in asks for itself.

It also keeps each day's Readiness, the Training Engine's judgement of how ready the Athlete is to train that day, as [Readiness](#readiness) describes.

## What is kept

Each value is a row of `wellness.measures`: the Athlete, the Provider and the Athlete's account there, the day, the measure, the value as the Provider sent it, its unit, whether it is plausible, and when TrainWise stored it.

| Measure              | Unit                               | Plausible       |
| -------------------- | ---------------------------------- | --------------- |
| `sleep duration`     | seconds                            | 1 s to 16 hours |
| `sleep score`        | a device's score out of 100        | 0 to 100        |
| `sleep quality`      | 1 great, 2 good, 3 average, 4 poor | 1 to 4, whole   |
| `resting heart rate` | beats per minute                   | 25 to 120       |
| `hrv rmssd`          | milliseconds                       | 5 to 250        |
| `hrv sdnn`           | milliseconds                       | 5 to 300        |

- **Two kinds of HRV.** RMSSD and SDNN are worked out differently from the same heartbeats and give different numbers, so each is a measure of its own and is never compared with the other.
  A later Provider, such as the phone's own health store, which reports SDNN, adds rows of its own `provider` beside these, so a night's HRV from two places is kept twice, each with where it came from.
- **The day.** Each value belongs to the Athlete's local date the Provider filed it under; a night's sleep belongs to the morning the Athlete woke on, as Intervals.icu files it.
- **As sent.** A value is never rounded, clamped or dropped.
  One no body produces, such as a resting heart rate of 4, is kept with `plausible` false, so a reader can leave it out and a person can still see what arrived.
  The ranges are wide on purpose, so they only catch what is wrong, not what is unusual; they live in `domain/wellness.ts`.

## Storing it

`recordWellnessFrom` takes what a Provider answered for a window of days, `oldest` to `newest`, both included, and makes what is stored from that Provider for those days match it, in one statement however many days:

- a value not yet stored is added;
- a value the Provider corrected replaces the stored one;
- a value the Provider no longer holds for a day in the window is removed, and a day outside it is never touched;
- a value unchanged is left as it was, `changed_at` included, so a repeat changes nothing and answers 0.

It answers how many values changed, so a later reader, such as Readiness, can tell whether anything moved.

Two reads of the same days can cross, so the later one to commit is not always the newer.
`wellness.fetches` keeps, per Athlete and Provider, when the newest fetch stored was sent; each write takes that row `FOR UPDATE` first, and one sent before it, or at the same time, answers `stale` and stores nothing, so the caller asks again rather than leave an older answer over a newer one.
`removeWellnessOfOtherAccounts` removes what another account at the same Provider sent, once the Athlete connects a different one, as [`providers`](../providers/README.md#connecting) does with Activities.

[`providers`](../providers/README.md#wellness) brings it in from Intervals.icu: once with the Import, then each morning when the phone asks for an Update, until the night is in, and every night.
Seeding gives each Synthetic Athlete a season of it under the Provider `synthetic`, as [the simulation](../../simulation/README.md#wellness) describes.

## Reading it

`wellnessOf` answers the Athlete's days from one date to another, oldest first, each with its values, and leaves out a day with none.
`hasMeasure` answers whether a Provider sent a measure for any day of a range, reading only the primary key, as the morning read asks on each Update.

## Readiness

Each morning the Athlete learns how ready they are to train today, and why: one of three words, ready, go easier or easy only, never a score, with each part set against their Usual Range, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names it.
The judgement itself is the Training Engine's `judgeReadiness`, whose rules and numbers [the engine README](../../engine/README.md#readiness) gives; this context gathers its input and keeps what it said.

`readinessToday` works out today's Readiness, in the Athlete's time zone, or with none the day it is furthest east, as the plan counts today, from their Wellness of today and the 42 days before, and from Form at the end of each of the 43 days before today, which it works out with the engine's `formBetween` from 252 more days of Activities read through [`training`](../training/README.md).
It stores the answer in `wellness.readiness`, one row per Athlete and day, with the engine version, the input it read and a SHA-256 of that input, so a judgement can always be explained and worked out again.
It stores again only when the hash or the engine version moved, so reading it again changes nothing, and never loads the input to tell.
Every reader goes through `readinessToday`, which works the day out afresh before it answers; nothing reads the stored row as it is.
So two requests that cross, one of which read just before newer Wellness committed, can leave the older answer stored for a moment, but never show it: the next read replaces it.

It runs whenever something may have moved it:

- when a Provider's wellness changes what is stored, in [`providers`](../providers/README.md#wellness), so this morning's is stored the moment the night arrives;
- on an Update's last page, which also takes in an Activity of an earlier day that arrived since, and a new day with nothing new yet;
- and when the Coach's `condition` tool reads it.

The Update carries today's Readiness and the Wellness of the 7 days up to it, taken from what Readiness read, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.

## Keeping it the Athlete's own

`wellness.measures`, `wellness.fetches` and `wellness.readiness` carry `athlete_id`, with the API's role holding `SELECT`, `INSERT`, and `UPDATE` of the value's own columns, `DELETE` of a measure, and `UPDATE` of a day's Readiness but never its Athlete or day, each through a policy on `athletes.current_athlete_id()`, as [the backend README](../../../README.md#the-pattern-a-new-context-copies) shows.
No query looks across Athletes, so `trainwise_jobs` holds nothing here.
[`athletes`' row-level security spec](../athletes/row-level-security.integration.spec.ts) checks the three tables' policies with every other schema's.
`wellnessEraser` deletes it when the Athlete erases their account, as [erasing an account](../../erasure/README.md) describes.

## Entry points

`index.ts` exports `recordWellnessFrom`, `removeWellnessOfOtherAccounts`, `wellnessOf`, `hasMeasure`, `readinessToday`, `readinessLoadsWindow`, `wellnessEraser`, the `MEASURES` with their `MEASURE_RULES`, and the types `ProviderWellnessDay`, `WellnessDay`, `WellnessValue`, `WellnessSource`, `WellnessWindow`, `WellnessFetch`, `Recording`, `Measure`, `Loads` and `StoredReadiness`.
