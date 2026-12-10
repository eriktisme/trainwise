# Wellness

What an Athlete's body says each morning about how they recovered: how long and how well they slept, their resting heart rate and their heart-rate variability (HRV).
TrainWise keeps one summary per day per measure, so Readiness can set this morning against what is usual for the Athlete, as [`PRODUCT.md`](../../../../PRODUCT.md) section 7 asks.
It keeps no raw samples, such as a night's heart-rate trace, and nothing the Athlete says about how they feel, which the Check-in asks for itself.

Nothing reads it yet: Readiness is the first slice that will.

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

`recordWellnessFrom` takes what a Provider holds for every day from a date on, and makes what is stored from that Provider match it, in one statement however many days:

- a value not yet stored is added;
- a value the Provider corrected replaces the stored one;
- a value the Provider no longer holds for a day in that range is removed;
- a value unchanged is left as it was, `changed_at` included, so a repeat changes nothing and answers 0.

It answers how many values changed, so a later reader, such as Readiness, can tell whether anything moved.
`removeWellnessOfOtherAccounts` removes what another account at the same Provider sent, once the Athlete connects a different one, as [`providers`](../providers/README.md#connecting) does with Activities.

[`providers`](../providers/README.md#wellness) brings it in from Intervals.icu: once with the Import, then each time Intervals.icu says it changed and every night.

## Reading it

`wellnessOf` answers the Athlete's days from one date to another, oldest first, each with its values, and leaves out a day with none.

## Keeping it the Athlete's own

`wellness.measures` carries `athlete_id`, with the API's role holding `SELECT`, `INSERT`, `DELETE` and `UPDATE` of the value's own columns, each through a policy on `athletes.current_athlete_id()`, as [the backend README](../../../README.md#the-pattern-a-new-context-copies) shows.
No query looks across Athletes, so `trainwise_jobs` holds nothing here.
`wellness.integration.spec.ts` shows another Athlete reading none of it and changing none of it, through queries that forget to filter.
`wellnessEraser` deletes it when the Athlete erases their account, as [erasing an account](../../erasure/README.md) describes.

## Entry points

`index.ts` exports `recordWellnessFrom`, `removeWellnessOfOtherAccounts`, `wellnessOf`, `wellnessEraser`, the `MEASURES` with their `MEASURE_RULES`, and the types `ProviderWellnessDay`, `WellnessDay`, `WellnessValue`, `WellnessSource` and `Measure`.
