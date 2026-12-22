# Training

What each Athlete actually did: it keeps their Activities, the sessions a device recorded, so the screens, the Training Engine and the Coach all read the same history.

It also sets each Activity beside the Workout it carried out, and keeps what only the Athlete can say about it: how hard it felt, what it was when it matched no Workout, and why it went differently from the plan.

## Where to start

| To change                                                    | Start at                                           |
| ------------------------------------------------------------ | -------------------------------------------------- |
| What another context or a Worker may call                    | `index.ts`                                         |
| How Activities are stored, removed and sent to the phone     | `adapters/postgres.ts`                             |
| Which Workout an Activity carried out, and which went missed | `app/match-activities.ts` and `domain/matching.ts` |
| How an Activity compares with its Workout                    | `domain/comparison.ts`                             |
| When the Athlete is asked a question                         | `domain/question.ts`                               |
| When the Coach writes a Workout Review                       | `domain/review.ts` and `app/review.ts`             |

## Updates

An [Update](../../../../packages/contracts/README.md#updates) brings the phone what changed since it last asked, so nothing that changed may be skipped.

- **Every change takes a new number.** A write that changes what the phone shows of an Activity, its Match, effort, question or hidden bests included, clears its `stored_seq` and calls `numberChanges` in the same transaction.
  The phone asks for what comes after the last number it was given, so a change without a new one never reaches it.
- **Numbers follow commits, not times.** Ordered by when each transaction began, the Update would skip an Activity whose transaction began first but committed last, as the Import's does while it waits for Intervals.icu.
  Test: `never loses an Activity when two writers overlap`.
- **Ask a Provider first, then number.** Numbering locks the Athlete's row in `training.update_counters` until the transaction ends, so any other write for that Athlete that takes a number waits.

## Time in zones

The Easy and hard screen in Progress, still behind a flag, shows how each week's time split between easy, steady and hard against the plan's intended split, so the Athlete sees whether their easy training was really easy.
Intervals.icu works out the seconds an Activity spent in each of the Athlete's Zones, and this context keeps them, each Zone counted as one of the three.

- **What was done and what was planned are counted alike.** The API counts Zones, and the phone counts the plan's steps, by the same table, `ZONE_KIND_OF_INTENSITY` in [`@repo/contracts`](../../../../packages/contracts/README.md).
  The plan's warm-ups and cool-downs count easy, as the watch records them.
- **The phone works out the weekly split**, as it does Fitness and Fatigue, so it opens offline and moves as soon as an Activity arrives.
- **A Zone counts whole, by where its middle sits.** So a sweet-spot ride held inside power Zone 4 counts hard, although the plan counts sweet spot steady.
- **Heart rate comes first**, since the Zones the plan sets are felt that way too; a run without it goes by pace, and a ride by power.
- **Only runs and rides** keep time in zones, since the plan's split covers only those.

## Matching Activities to Workouts

After a run, the Athlete sees it next to what was planned: whether it carried out a Workout, step by step on target or not, and which Workouts went missed.
Planned versus done is how TrainWise knows what really happened, which every later adaptation of the plan depends on.

- **Training never reads planning**, because [planning](../planning/README.md) already reads this context's Activities.
  What training needs from it arrives as a function, the Workouts as `WorkoutsPlanned` and the pain rule as `reportPain`, which the jobs Worker and the API's Command registry pass in.
- **Matching is asked for whenever its result may change**, by a `match activities` message: Activities were stored or removed, a Season Plan was approved, an answer freed a Workout, or the phone moved to another time zone.
  Each run matches its days again from scratch, so asking once too often changes nothing.
- **Time passing asks too.** The hourly run asks for each Athlete whose day reached 04:00 where they are, and the nightly run for every Athlete with an approved Season Plan, so a missed hourly run costs a day at most.
- **A Workout is missed only once its day has ended where the Athlete is.**
  Until their phone has sent a [time zone](../athletes/README.md#time-zone), the day must have ended everywhere on Earth, so Monday's Workout can take until the nightly run of Wednesday.
  Test: `marks a Workout missed once its day has ended where the Athlete is, not everywhere`.
- **Only days an approved Season Plan covers are matched**, so years of imported history never wait for an answer.
  Test: `leaves an Activity on a day no Season Plan covers alone`.
- **A moved Workout can still be done on the day it left.** The session may have been done before the move reached TrainWise, as when the watch had not synced, and the later day would otherwise plan it a second time.
  So planning names the day it came from, `movedFrom`.
  Test: `files a run done on the day its Workout was moved off as that Workout, so the later day does not plan it again`.
- **After a swap for [Readiness](../planning/README.md#easier-days), either session may be the one done.** Planning names the easier Workout it brought in as `swappedWith`.
  An Activity that day goes to whichever of the two it is closer to, and the other is not missed.
- **Step by step needs a webhook.** Intervals.icu sends the parts of an Activity only when it is fetched alone, as a webhook does.
  One that came only from a list, as the Import and the nightly catch-up fetch them, is compared as a whole until then.
  Test: `compares only the whole Workout when the Activity came without its parts`.

## Perceived effort

The watch measures what the body did; only the Athlete knows how hard it felt.
So any Activity of theirs, matched or not, takes one optional answer to "How hard did it feel?", from 1 to 10, which the Coach and later decisions can weigh beside what was measured.

- **What the Athlete says never changes what was measured.** Their effort and their answers are kept in tables apart from the Activity, and what they hide from their bests is kept in columns no Provider writes, so storing the Activity again loses none of it.
- **One effort per Activity, however it was asked.** An [Activity Question](#activity-questions) takes its optional effort through the same `rateEffort` Command, never as part of its answer.

## Hidden bests

A GPS jump can give a run a 5 km in an impossible time, and a power meter a spike, and a false best then hides every real one for a year.
Efforts past what any person has done never count, by fixed limits the [Training Engine](../../engine/README.md#noticing-what-the-athlete-should-know) and the app hold; one that gets through anyway, the Athlete hides.

Each `hideBests` Command hides or shows one effort, such as a 5 km a GPS jump spoiled while the 10 km around it is real, or the whole Activity, and never sends the whole list.
So two made on two phones, or offline, both hold, whatever order they arrive in.

## Activity Questions

Most Activities say all there is to say, so TrainWise asks nothing about them.
When one departs from its Workout in a way only the Athlete can explain, it asks one short question, answered with a tap, so a session cut short because it hurt is not read like one cut short on purpose, as section 4.5 of the [product brief](../../../../PRODUCT.md) asks.

- **With looking at Activities off**, in the Athlete's [Coach Settings](../athletes/README.md#coach-settings), no new question is asked, and one that no longer applies is still withdrawn.
- **Pain is always passed on.** "It hurt" reaches [planning's pain rule](../planning/README.md#pain) even when the question no longer waits.
  Test: `still hands "it hurt" to the pain rule once the question no longer waits, keeping no answer`.
- **A Pain Report outlives its answer.** Changing the answer afterwards leaves the Pain Report and its Proposal as they are, and answering "it hurt" again sends a new one, since the pain rule already reads more than one.

## Workout Reviews

Most finished Workouts need no comment, so the Coach writes a [Workout Review](../../../../GLOSSARY.md) only of one that stands out, and the Athlete hears about the sessions that matter without reading about every easy run.
Training decides when one is due; the [Coach writes it](../coaching/README.md#workout-reviews).

## Limits

The numbers an athlete notices, each changed only together with its constant.
The owner set all of them but the last, which is a default.

| What                                          | Limit                                                                                                            | Held by                                              |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| An Activity can match a Workout               | It lasted from half to twice the planned time                                                                    | `SHORTEST` and `LONGEST` in `domain/matching.ts`     |
| Time and Training Load are on target          | Within 10% of the plan, either way                                                                               | `AMOUNT_TOLERANCE`                                   |
| A Workout is only partly completed            | Under 80% of its time, or fewer repeats than planned                                                             | `COMPLETED_SHARE`                                    |
| An Activity can be done in place of a Workout | At most 7 days before or after it                                                                                | `REPLACES_WITHIN_DAYS`                               |
| Slow or weak enough to ask about              | More than 5% under the band for pace or power, in at least half the main steps with a target                     | `WELL_OFF` and `atLeastHalf` in `domain/question.ts` |
| Heart rate high enough to ask about           | More than 3% above its band, with pace or power not above its own, in at least half the main steps with a target | `HARD_HEART_RATE` and `atLeastHalf`                  |
| How long a question waits                     | 3 days after the Activity's day                                                                                  | `QUESTION_DAYS`                                      |
| An effort far from what the Workout intends   | 3 points or more, either way                                                                                     | `FAR_FROM_PLAN`                                      |
| A Workout Review can still be asked for       | Until 5 days after the Activity's day                                                                            | `REVIEW_DAYS`                                        |

## Owner choices

- The owner set the matching [limits](#limits): how long an Activity may last to match, what is on target or partly completed, and how far off a replaced Workout may be.
  No reason is recorded for the numbers, so ask before changing one (`AMOUNT_TOLERANCE`, `COMPLETED_SHARE`, `REPLACES_WITHIN_DAYS`, `domain/matching.ts`).
- The owner set the question [limits](#limits): how far off asks, in how many of the main steps, and how long the question waits.
  No reason is recorded for the numbers, so ask before changing one (`WELL_OFF`, `HARD_HEART_RATE`, `QUESTION_DAYS`).
- [Time in zones](#time-in-zones) goes by heart rate before pace or power, for the reason given there (`goes by heart rate, then by pace for a run and power for a ride, as without a threshold heart rate`).
- A Workout stands out for an Activity Question's four reasons, for an effort rated [far from what it intends](#limits), or for being clearly ahead of its targets, so an ordinary one costs nothing and good news is told too (`reasonsToReview`).
- A Workout Review waits until its question is answered or expires, so the answer shapes it rather than the Coach guessing (`waits for the answer to the question about a run cut short, then asks`).
- No Workout Review is written with looking at Activities off, since it follows the Athlete's Coach Settings (`asks at once for a run clearly ahead, and for none of an ordinary run or with looking at Activities off`).
