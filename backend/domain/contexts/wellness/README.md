# Wellness

What an Athlete's body says each morning about how they recovered: how long and how well they slept, their resting heart rate and their heart-rate variability (HRV).
TrainWise keeps one summary per day per measure, so Readiness can set this morning against what is usual for the Athlete, as [`PRODUCT.md`](../../../../PRODUCT.md) section 7 asks.
It keeps no raw samples, such as a night's heart-rate trace.

It also keeps each day's [Readiness](#readiness), the Training Engine's judgement of how ready the Athlete is to train that day, and each day's [Check-in](#check-ins), the one-tap question about how the Athlete feels that TrainWise asks only when the answer could change today.

## Where to start

| To change                                                   | Start at                 |
| ----------------------------------------------------------- | ------------------------ |
| What another context or a Worker may call                   | `index.ts`               |
| Which measures are kept, and what counts as plausible       | `domain/wellness.ts`     |
| How a Provider's days are stored and corrected              | `adapters/postgres.ts`   |
| What the phone may send                                     | `app/record-wellness.ts` |
| How today's Readiness is worked out, and a Check-in decided | `app/readiness.ts`       |
| How an answer to a Check-in is kept or refused              | `app/check-ins.ts`       |

## What is kept

- **Two kinds of HRV are two measures.** RMSSD and SDNN are worked out differently from the same heartbeats and give different numbers, so they are never compared, and each keeps its own Usual Range.
  Apple Health reports SDNN and Intervals.icu usually RMSSD.
- **Two sources are kept side by side.** A night from Intervals.icu and from the phone is kept twice, each with where it came from, and neither is ever written over the other.
- **As sent.** A value is never rounded, clamped or dropped.
  One no body produces, such as a resting heart rate of 4, is kept and marked not plausible, so a reader can leave it out and a person can still see what arrived.
- **What is stored matches the Provider's newest answer**, for the days it was asked about and no others, so a value corrected or removed there follows here.
  Two reads of the same days can cross, so one sent before what is stored writes nothing and is asked again.
  Test: `never lets a fetch sent earlier, or at the same time, overwrite or remove what another stored`.
- **Connecting another account at a Provider removes what the last one sent**, as it does Activities.

[`providers`](../providers/README.md#wellness) says when it is brought in from Intervals.icu, and [the simulation](../../simulation/README.md#wellness) how a Synthetic Athlete gets a season of it.

## Wellness from the phone

An Athlete whose watch does not reach Intervals.icu, such as an Apple Watch, still gets Readiness from the Wellness their iPhone holds.
Apple Health can be read only on the phone, so the app works out one summary per day per measure there and sends it, as section 11 of [`PRODUCT.md`](../../../../PRODUCT.md) describes.

- **Only once the Athlete [agreed to the use of their health data](../athletes/README.md#consents).**
- **A newer summary is never overwritten by an older one from the same phone**, since its outbox sends Commands in the order they were made.
  With two phones, each day's value of a measure follows [`sync`'s rule](../sync/README.md#two-phones).
- **One bad night never costs the others.** A value no body produces is marked, and the rest of its batch is kept too.
  Test: `keeps a value no body produces, marked, beside the rest of its batch`.
- **A day that has not begun anywhere yet refuses the whole batch**, since the phone's clock or its sums are wrong.
  The Athlete's stored time zone is not asked, because it moves only with an Update, so a traveller is never refused.
  Test: `refuses a day that has not begun anywhere, keeping none of the batch, but takes a traveller’s morning ahead of UTC`.
- **Nothing more runs when it arrives**: the Update the phone asks for after sending works Readiness out from it.

When both sources have this morning, [the engine](../../engine/README.md#readiness) chooses which one each part reads:

- **The source that can judge**, the one with a Usual Range, so Readiness never goes blank while a source can judge.
  When both can, Intervals.icu's, since section 11 trusts it most and Garmin's data reaching it directly is more complete.
  The Athlete cannot choose for now.
- **Each source against its own Usual Range**, since two devices often differ steadily, and a mixed range would read a usual morning as off.
- **A real disagreement about sleep or resting heart rate is flagged**, as a note beside the part, rather than silently choosing; a smaller difference is two devices measuring the same night a little differently.
  The judgement reads only the source it chose.
  Test: `keeps both sources of one night, reads Intervals.icu’s, and flags a real disagreement`.

## Readiness

Each morning the Athlete learns how ready they are to train today, in one of three words and never a score, and why.
The judgement is the Training Engine's, with its rules in [the engine README](../../engine/README.md#readiness); this context gathers its input and keeps what it said.

- **What shows the Athlete today's Readiness, or acts on it, asks `readinessToday`**, which works it out afresh before it answers, so a row stored a moment before newer Wellness arrived is never shown as today's.
  Two readers take the stored days as they are: Insights, to look back over several mornings, and the support console's health data gate.
- **It is worked out whenever something may have moved it**: when a Provider's wellness changes what is stored, on an Update's last page, and when the Coach asks how the Athlete is.
- **Each day keeps the engine version and the input it was judged on**, so a judgement can always be explained and worked out again.

[`planning`](../planning/README.md#easier-days) offers an easier day from it, or withdraws one once it recovers.

## Check-ins

Most mornings TrainWise asks the Athlete nothing.
On a morning when how they feel could change what they do, such as a hard session planned while their HRV sits a little low, it asks one short question or a few, each answered with a tap.
Whether to ask, and what, is [the engine's](../../engine/README.md#asking-a-check-in); this context decides when, keeps the decision and the answers, and turns the answers into parts of Readiness.

- **Decided once a day**, the first time either happens: Readiness is worked out once last night's sleep is in, or the Athlete opens the app in front, even with no night in yet.
  A later night or a changed plan never asks again that day.
- **A background Update leaves the day open until the night is in**, so one at 02:00 never settles it.
  Test: `leaves the day open through a background Update before the night, then asks once the night arrives, and keeps that`.
- **The Coach never decides one**, though it reads Readiness.
- **A decision made with too little to judge is never kept**, so the night arriving later still decides.
  Test: `never keeps a decision made with too little to judge`.
- **What was asked never changes**, only the answers do; with two phones the answer made last wins.
- **It waits until the end of its day where the Athlete is**, judged by when they answered, so an answer made offline counts when it arrives.
  With no time zone from their phone, it waits until the day has ended everywhere.
  An answer that arrives after its day is kept, but changes no Readiness, since only today's is worked out.
- **Pain is always passed on.** Soreness that hurts carries a Pain Report to [planning's pain rule](../planning/README.md#pain), as an [Activity Question](../training/README.md#activity-questions)'s "it hurt" does, even when the Check-in no longer waits.
  Test: `passes soreness that hurts to the pain rule, even once the Check-in has expired`.
- **The answers are the Athlete's own account**, kept apart from what was measured, and a closed scale, never their own words, since they may be health data.
  No question names or asks about an illness.

## Keeping it the Athlete's own

No query looks across Athletes, so `trainwise_jobs` holds nothing here; a job reads or stores it only as the one Athlete it acts for.
The API may correct a value, a day's Readiness or an answer, and never move one to another Athlete or day.
The [row-level security spec](../athletes/row-level-security.integration.spec.ts) checks its tables with every other schema's.

## Limits

The numbers an athlete notices, each changed only together with its constant.
Both are defaults; those of the judgement itself are [the engine's](../../engine/README.md#limits).

| What                                    | Limit                    | Held by                               |
| --------------------------------------- | ------------------------ | ------------------------------------- |
| Days of Wellness shown beside Readiness | 7, today included        | `WELLNESS_WEEK_DAYS`                  |
| How long a Check-in waits               | Until the end of its day | `recordCheckIn` in `app/check-ins.ts` |
