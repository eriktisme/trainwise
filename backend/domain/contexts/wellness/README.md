# Wellness

What an Athlete's body says each morning about how they recovered: how long and how well they slept, their resting heart rate and their heart-rate variability (HRV).
TrainWise keeps one summary per day per measure, so Readiness can set this morning against what is usual for the Athlete, as [`PRODUCT.md`](../../../../PRODUCT.md) section 7 asks.
It keeps no raw samples, such as a night's heart-rate trace.

It also keeps each day's Readiness, the Training Engine's judgement of how ready the Athlete is to train that day, as [Readiness](#readiness) describes, and each day's Check-in, the one-tap question about how the Athlete feels that TrainWise asks only when the answer could change today, as [Check-ins](#check-ins) describes.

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
  Apple Health reports SDNN and Intervals.icu usually RMSSD, so the two are never set against each other, and each keeps its own Usual Range.
- **Two sources.** Each row keeps its `provider`, so a night from Intervals.icu and from the phone is kept twice, each with where it came from, and neither is ever written over the other, as [Wellness from the phone](#wellness-from-the-phone) describes.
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

## Wellness from the phone

An Athlete whose watch does not reach Intervals.icu, such as an Apple Watch, still gets Readiness from the Wellness their iPhone holds.
Apple Health can be read only on the phone, so the app works out one summary per day per measure there and sends it, as section 11 of [`PRODUCT.md`](../../../../PRODUCT.md) describes; the app's side is #180.

- **The Command.** `recordWellness` carries a batch of daily summaries from one phone Provider, `apple health`, each a day, a measure and a value: seconds of sleep filed under the morning the Athlete woke, a resting heart rate in beats per minute, or HRV as SDNN in milliseconds, as [`@repo/contracts`](../../../../packages/contracts/README.md#what-you-will-find) shapes it.
  It is a [Command](../sync/README.md), so its ID, made on the phone, means sending it again changes nothing.
- **Kept beside Intervals.icu's.** Each value is a row of `wellness.measures` under its own Provider, with `phone` as its account, since Apple Health has no account TrainWise can see.
  A day and measure sent again replace only the phone's own value, and leave the row as it was when the value is the same; Intervals.icu's row of that day is never touched.
  The outbox sends a phone's Commands in the order they were made, so a newer summary is never overwritten by an older one from the same phone.
- **As sent.** A value no body produces is kept with `plausible` false, as a Provider's is, and the rest of its batch is kept too, so one bad night never costs the phone the others.
- **Refused.** A day that has not begun anywhere yet, after the day it is furthest east, means the phone's clock or its sums are wrong, so the batch is refused as `wellness in the future` and none of it is kept.
  It never reads the Athlete's stored time zone, which an Update moves only later, so a traveller whose phone sends before its first Update abroad is never refused.
  More than `WELLNESS_BATCH_LIMIT` values, 150, three measures of the 43 days Readiness reads with room, is refused as `invalid payload`, so the phone sends a long history in several.
- **Readiness.** The Update the phone asks for after sending takes it in, as it does any Wellness, so nothing more runs when it arrives.

Which source Readiness reads, and when the two disagree, is the Training Engine's, as [the engine README](../../engine/README.md#readiness) gives:

- **The source that can judge.** When both have this morning, Readiness reads the one with a Usual Range, so it never goes blank while a source can judge, and when both can, Intervals.icu's, since section 11 trusts Intervals.icu most and Garmin's data reaching it directly is more complete.
  The Athlete cannot choose for now.
- **Each source its own Usual Range.** A value is judged only against a Usual Range made of its own Provider's days, so a morning only the phone has yet is judged against the phone's range, or reads `short-history` while the phone has fewer than 14 days.
  Two devices often differ steadily, such as a watch that reads every night 50 minutes shorter, so a mixed range would read a usual morning as off.
  Each part says which Provider its value came from.
- **A real disagreement is flagged.** When the other source's value of the same day sits more than an hour of sleep or more than 5 beats a minute away, the part carries it as its `disagreement`, a data quality note the app can show, rather than silently choosing.
  A smaller difference is two devices measuring the same night a little differently, and says nothing.
  The judgement still reads only Intervals.icu's value.

## Reading it

`wellnessOf` answers the Athlete's days from one date to another, oldest first, each with its values, and leaves out a day with none.
`hasMeasure` answers whether a Provider sent a measure for any day of a range, reading only the primary key, as the morning read asks on each Update.

## Readiness

Each morning the Athlete learns how ready they are to train today, and why: one of three words, ready, go easier or easy only, never a score, with each part set against their Usual Range, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names it.
The judgement itself is the Training Engine's `judgeReadiness`, whose rules [the engine README](../../engine/README.md#readiness) gives and whose numbers are in `readiness.ts`; this context gathers its input and keeps what it said.

`readinessToday` works out today's Readiness, in the Athlete's time zone, or with none the day it is furthest east, as the plan counts today, from their Wellness of today and the 42 days before, their answers to today's Check-in, and from Form at the end of each of the 43 days before today, which it works out with the engine's `formBetween` from 252 more days of Activities read through [`training`](../training/README.md).
It stores the answer in `wellness.readiness`, one row per Athlete and day, with the engine version, the input it read and a SHA-256 of that input, so a judgement can always be explained and worked out again.
It stores again only when the hash or the engine version moved, so reading it again changes nothing, and never loads the input to tell.
Every reader goes through `readinessToday`, which works the day out afresh before it answers; nothing reads the stored row as it is.
So two requests that cross, one of which read just before newer Wellness committed, can leave the older answer stored for a moment, but never show it: the next read replaces it.

It runs whenever something may have moved it:

- when a Provider's wellness changes what is stored, in [`providers`](../providers/README.md#wellness), so this morning's is stored the moment the night arrives;
- on an Update's last page, which also takes in an Activity of an earlier day that arrived since, a new day with nothing new yet, and the Athlete's answers to today's Check-in;
- and when the Coach's `condition` tool reads it.

The first two also decide today's Check-in, as [Check-ins](#check-ins) describes; the Coach never does.

The Update carries today's Readiness and the Wellness of the 7 days up to it, taken from what Readiness read, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.
Right after the Update's last page and a night's arrival work it out, [`planning`](../planning/README.md#easier-days) offers an easier day from it when it says to go easier, or withdraws one once it recovers.

## Check-ins

Most mornings TrainWise asks the Athlete nothing.
On a morning when how they feel could change what they do, such as a hard session planned while their HRV sits a little low, it asks one short question or a few, about energy, soreness, motivation or how ready they feel, each answered with a tap from a short scale against how they usually feel: worse, as usual or better, and for soreness also that it hurts.
Whether to ask, and what, is the Training Engine's `checkInFor`, whose rules [the engine README](../../engine/README.md#asking-a-check-in) gives; this context decides when, keeps the decision and the answers, and turns the answers into parts of Readiness.

- **When it is decided.** Once a day, the first time either happens: Readiness is worked out once last night's sleep is in, from [`providers`](../providers/README.md#wellness) or any Update, or the Athlete opens the app in front, an Update with `?foreground=1`, even with no night in yet.
  The phone's background task never sends that flag, so an Update at 02:00 leaves the day open for the night.
  A decision made with too little to judge is never kept, so the night arriving later still decides.
  The decision reads today's Readiness before any answer, and from [`planning`](../planning/README.md) today's Workouts of the approved Season Plan, the Interruptions and the Pain Reports of the last four weeks, through `checkInDayOf`.
- **Once.** It is kept in `wellness.check_ins`, one row per Athlete and day, with no questions when nothing is asked, so a day is decided once and asked at most once, however often Readiness is worked out, and two requests deciding at once keep the first.
  A later night or a changed plan never asks again that day.
- **The Update.** The Update's last page carries today's `checkIn` while it has questions, with the doubts behind them and the answers so far, and null otherwise, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.
- **Answers.** The `recordCheckIn` Command gives or changes answers to the Check-in of a day, each question at most once; a question it leaves out keeps its answer, and the same answers again change nothing.
  Each answer keeps when it was made, so with two phones the one made last wins, and an older one arriving later is skipped.
  Each answer becomes a part of that day's Readiness the next time it is worked out, which the same Update does, so the Athlete sees their answer move it.
- **Expiring.** A Check-in waits until the end of its day where the Athlete is.
  An answer made before then counts when it arrives later, as from a phone offline, since a Command carries when it was made, never later than the server's clock; with no time zone from their phone it counts until the day has ended everywhere.
  One made after is refused as `check-in expired`, a day with no questions, or another Athlete's, as `check-in not found`, and an answer to a question not asked as `question not asked`, each with a sentence the phone shows.
  An answer made offline for a day that has passed is kept, but changes no Readiness, since only today's is worked out.
- **It hurts.** Soreness that hurts carries a Pain Report, as `reportPain` takes one, and the API's Command registry hands it to [planning's pain rule](../planning/README.md#pain) in the same transaction, so it leads to the same Proposal as reporting pain, as an [Activity Question](../training/README.md#activity-questions)'s "it hurt" does.
  The pain reaches the pain rule even when the Check-in no longer waits, so it is accepted then and only the answer is not kept; the row keeps the ID of the last Pain Report an answer made.
- **Their own account.** The answers are kept apart from what was measured, as the Athlete's own view, and a closed scale, never their own words, since they may be health data.
  No question names or asks about an illness.

## Keeping it the Athlete's own

`wellness.measures`, `wellness.fetches`, `wellness.readiness` and `wellness.check_ins` carry `athlete_id`, with the API's role holding `SELECT`, `INSERT`, and `UPDATE` of the value's own columns, `DELETE` of a measure, `UPDATE` of a day's Readiness but never its Athlete or day, and `UPDATE` of a Check-in's answers, Pain Report and when they were given, never what was asked, each through a policy on `athletes.current_athlete_id()`, as [the backend README](../../../README.md#the-pattern-a-new-context-copies) shows.
No query looks across Athletes, so `trainwise_jobs` holds nothing here.
[`athletes`' row-level security spec](../athletes/row-level-security.integration.spec.ts) checks the four tables' policies with every other schema's.
`wellnessEraser` deletes it when the Athlete erases their account, as [erasing an account](../../erasure/README.md) describes.

## Entry points

`index.ts` exports `recordWellnessFrom`, `removeWellnessOfOtherAccounts`, `wellnessOf`, `hasMeasure`, `readinessToday`, `judgementsBetween`, each stored morning's Readiness judgement between two days, which the coaching context reads for [Insights](../coaching/README.md#insights), `readinessLoadsWindow`, `recordCheckIn`, `wellnessCommands`, with `recordWellness`, `wellnessEraser`, the `MEASURES` with their `MEASURE_RULES`, and the types `ProviderWellnessDay`, `WellnessDay`, `WellnessValue`, `WellnessSource`, `WellnessWindow`, `WellnessFetch`, `Recording`, `Measure`, `Loads`, `Deciding`, `StoredReadiness`, `StoredCheckIn`, `CheckInGiven`, `CheckInRecorded` and `CheckInRefusal`.
