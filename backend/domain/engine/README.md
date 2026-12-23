# Training Engine

An Athlete gets a Season Plan built for their Goal Events and the time they really have: Phases from Base to Taper, each Week filled with Workouts that fit their days and hours, and nothing planned while they are ill, injured or away.
The Training Engine is the rules-based part of TrainWise that makes that plan, as section 5.1 of the [product brief](../../../PRODUCT.md) asks, so the Coach can explain a plan but never invent one.

It also drafts the changes that answer pain, Missed Workouts, a race and a poor morning, and works out Readiness, Forecasts and Insights.
[`GLOSSARY.md`](../../../GLOSSARY.md) defines the names used here.
The code and its comments say how each rule works and where its number comes from; this file holds what no single file says.

## Where to start

`planSeason` makes a plan and `renderPlan` shows it as text; `index.ts` lists everything a context may call, and `inputs.ts` what each needs.

| To change                                        | Start at                                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| A number a plan is made with                     | `rules.ts`                                                                                |
| Which Phases and Weeks a season has              | `season.ts`                                                                               |
| What a day allows, under time off or near a race | `calendar.ts`                                                                             |
| How a Week is filled                             | `week.ts`                                                                                 |
| How load carries from Week to Week               | `plan-season.ts`                                                                          |
| What a session holds                             | `templates.ts`, and [`@repo/strength`](../../../packages/strength/README.md) for strength |
| Which changes to a plan are refused              | `check.ts`                                                                                |
| What a reason code means                         | `reasons.ts`                                                                              |

## What every change keeps

- **The same inputs and engine version always give the same answer**, so any stored decision can be replayed.
  The engine reads no database, network, clock or randomness, and the order a list arrives in never matters.
  Tests: `purity.spec.ts` and `gives the same plan for the same inputs, in whatever order the lists arrive`.
- **It imports nothing from a context.**
  A context maps its records onto the engine's own input types, so it can change its tables freely.
- **An old Version's input still gives the plan it gave.**
  So a new input is optional, and leaving it out plans as before.
- **A changed decision needs a new `ENGINE_VERSION`** when a Version, a Forecast, a Readiness or a Threshold Proposal's answer stores the version it was worked out under.
  Workout Options, easier days, race recovery, Race Weeks, fuelling and Insights store none, so changing them needs no new version; a Proposal stores its changes whole.
  A change to what `checkChange` allows does need one.
- **Every decision carries a reason**, a code and its numbers, never prose, so the app can word and translate it and a test can check it.

## Which Sports

The Athlete says which Sports they want to train, their Chosen Sports, so a plan never trains a Sport they did not ask for.

- **A Goal Event ahead in a Sport left out brings it back**, since the plan trains towards every Goal Event, and the plan says so.
- **A Sport with no history shares the same Training Load**, so adding one splits the load rather than adding to it.
- **Choosing strength and having a gym are two things.**
  The gym only says what equipment a strength session may use: with one it uses weights, without one body weight.
- **Mobility is planned only when chosen.**
- **An Athlete who never chose** gets every endurance Sport with a Goal Event ahead or recent training, and strength when they can get to a gym.

## The season

The season is worked back from its Anchors: every A Goal Event, and a lower one after the last A, so a season that ends on a B sportive still builds towards it.

- **Base** builds easy volume, with tempo and sweet spot.
- **Build** adds threshold and VO2max sessions, for up to eight Weeks.
  Two Sports take turns at them; a Week where VO2max costs a session, or tops 8% of the running, has threshold in both.
- **Peak** holds the load and turns the hard sessions specific to the Goal Event.
- **Taper** cuts volume and keeps the hard sessions.
- **Recovery** has no hard session.

| Goal Event                     | Taper Weeks, its own Week included | Recovery Weeks after |
| ------------------------------ | ---------------------------------- | -------------------- |
| A marathon, 42 km or more      | 3                                  | 2                    |
| A half marathon, 21 km or more | 2                                  | 1                    |
| A shorter A run                | 1                                  | 1                    |
| An A ride of 150 km or more    | 2                                  | 1                    |
| A shorter A ride               | 1                                  | 1                    |
| B, as an Anchor                | 1                                  | 1                    |
| C, as an Anchor                | 1                                  | none                 |

- **A B Goal Event inside the season** gets a lighter Week and easy days around it, unless it falls in an A's Taper, which already eases.
- **A C Goal Event is trained through**, with only the days beside it easy.
- **A recovery Week follows every three loading Weeks** of Base and Build, unless time off just gave that rest.
- **A Draft made mid-season carries on that rhythm**, since it is a new plan but not a new season for the Athlete.
  `loadingWeeksUpTo` counts the loading Weeks lived, and the planning context passes them in as `loadingWeeksBefore`.
  Test: `never makes more than three loading Weeks in a row with the Weeks lived before a Draft started on any day`.

### Two close Goal Events

When the Recovery after one Anchor and the Taper before the next do not both fit, the plan weighs them rather than refusing, and says what it gave up and for which.

- **The first always keeps its own Taper**, and the second is raced on the fitness built for the first.
- **A higher Priority, or the same Sport again, keeps the whole Recovery**, and the second's Taper takes what is left.
- **Equal Priority in different Sports** keeps one Week of Recovery and gives the rest to the second's Taper.
- The second Sport's long session stays a set part of the Week's time in its Sport (`longShare`), and does not grow towards its own Goal Event.
- What it costs shows in each Goal Event's [Forecast](#forecasting-a-goal-event), as `gives-way`.

`recoveryBetween` in `season.ts` gives the reasons.

## Filling a Week

A Week's target Training Load comes from the training level: the load of the last full loading Week, or the average of the four weeks before the plan.
Then `week.ts` places the sessions that matter most first.

1. **Long sessions**, on the weekend where the Athlete has it: the long ride on Saturday and the long run on Sunday, which may follow each other.
2. **Hard sessions**, kept a day apart from each other, from the day after a long session and from Goal Events, across both Sports and the end of a Week.
3. **Strength**, once a Week, on a hard day with room for two, which keeps hard days hard, or an easy day away from the days that matter.
4. **Easy sessions**, spread over the days left.
5. **Mobility**, last.

- **Most of a Week stays easy**, near the 80 to 20 split of easy to hard that Seiler and Kjerland (2006) found in well-trained endurance athletes.
- **A Week gives up a session rather than its rules**, and says which and why.
  A long session too short to be one is left out, and hard sessions that do not fit are shortened before one is dropped.
- **Hard sessions come before strength across a Week's edge too.**
  Weeks are filled one at a time, so strength stays off a Sunday when the next Monday may be hard, unless no other day takes it.
- **Strength gives way in this order:** first keeping off the day before a long session, then strength itself.
- **A Week with a day the Athlete trains never ends empty without a word**: it keeps one easy session, or says what left no room.

### How long a run gets

- **No run is over 10% longer than the longest of the 30 days before it**, in history or the plan, races left out.
  A runner with none starts at 30 minutes.
- **A hard run gets shorter for it but is never dropped**, so one at its Template's shortest, at most 47 minutes, can be past the limit.
- **Towards an A half marathon or marathon the long run grows** through Base and Build, to be longest in Peak, at what a Forecast calls long enough.

### Mobility

- **It never takes time from riding, running or strength**, and the Week's other Workouts are exactly those it holds without mobility.
- **It goes on a rest day, or else after an easy session**, never beside a hard, long or strength session or on a Goal Event's day.
  A second session on a day for mobility needs no double day.
- **The Week's Training Load leaves it out**, so it never moves the training level or the load limit.
- **A missed one is not worth a Proposal**, so [`planning`](../contexts/planning/README.md) drafts none.

## The load limit

No Week holds more Training Load than 10% above the busiest of the four before it, well inside what the sources tie to injury (`RAMP_CAP`).
A loading Week aims for 7% more, so the limit is a ceiling and not the target.

- **Any Week may hold two easy hours**, so a restart from nothing is never stuck at zero.
- **What the Athlete already did in the Week the plan starts counts towards its limit**, but not in the Week's own Training Load, so its load and its minutes describe the same Workouts.
- **A Goal Event's own Training Load is left out**, until the engine can estimate it.

## Interruptions and Restrictions

No Goal Event or Target overrides an Interruption or its Restriction.

- **Time off plans nothing at all**: a holiday, travel, busy time, gear out of use, or an illness, injury or surgery that carries no Restriction, or carries `no-training`.
  Only two things leave something to train: Sports Still Possible, or a Restriction other than `no-training`.
  Time off until cleared plans nothing to the end of the plan, whatever it allows.
- **A Goal Event inside time off is left out**, and the plan names it so the Athlete can move or drop it.
- **Sports Still Possible** are for an Athlete who is healthy but away or without their bike.
  They keep hard and long sessions and strength in those Sports, and the days do not count as time off.
  Each Sport grows at most 10% over its own busiest recent Week, and the missing Sport's load is dropped rather than piled onto the others.
  The Weeks after grow from what the Week would have held without the time off, so nothing missed is made up.
- **A Restriction other than `no-training` plans easy sessions only**, one a day, with no long session and no strength, since the engine cannot know which part of the body is hurt.
- **Two that overlap both hold.**
- **Training restarts easy.**
  An illness, injury or surgery is followed by 7 easy days without long sessions or strength, and a holiday or travel of 3 days or more by 3 easy days.
- **Nothing is made up.**
  The longer the time off, the lower the training level comes back, and the first full Week is capped at the same share of the busiest Week before it.

The phone's preview of time off and the [simulated seasons](../simulation/README.md) restate these rules, so a change here is a change there too.

## Pain

When the Athlete reports pain the plan stops pushing, as section 7 of the [product brief](../../../PRODUCT.md) asks: no diagnosis, no training through possible injury, and a professional when it may matter.
`painEasings` turns each Pain Report into a Restriction by a fixed rule, so no model decides what is safe.

| The report                                                       | Restriction   | Days, its own day included | See a professional |
| ---------------------------------------------------------------- | ------------- | -------------------------- | ------------------ |
| Severe, changing how they move, in the chest, or lasting a week  | `no-training` | 7                          | yes                |
| Moderate, in the foot or ankle, shin or calf, knee, thigh or hip | `no-running`  | 5                          | no                 |
| Moderate in the back or upper body                               | `easy-only`   | 5                          | no                 |
| Mild                                                             | `easy-only`   | 3                          | no                 |

- **The phone holds a copy**, `painEasings` in [`@repo/contracts`](../../../packages/contracts/README.md), so it can say what to do with no signal.
  Change both together.
  Test: `matches the copy the phone words its advice from, in @repo/contracts`.
- **Reporting pain again lengthens a Restriction and never lifts it.**
- **Every plan keeps it as an Interruption**, so no Goal Event or Target loosens it.
- **A race inside it stays in the plan**, marked `confirm-race`, so the Athlete is asked whether they still race.
- **Easy days follow it**, as after an injury when it stopped training, and as after a holiday otherwise.
- **Today is only ever eased**, and not once something today is done, since that cannot be undone.
- **The app words the reasons**, in fixed words that name no condition.

## Missed Workouts

TrainWise answers a Missed Workout with a Resolution and never crams it into the rest of the Week, as section 6 of the [product brief](../../../PRODUCT.md) asks.
`resolveMissed` answers a Week's Missed Workouts together.

- **Easy sessions, strength and Goal Events are skipped**, since easy volume is never made up.
- **A hard or long session takes the place of a later easy one** of its Sport in its Week, as planned or shortened, or is skipped where none fits.
- **The rest of the Week never gains Training Load, minutes or a session.**
- **It still stands on its day**, so a hard session placed after it keeps a day apart from it, as it would from one done.

## Workout Templates

Every Workout comes from a proven structure in `templates.ts`, whose repeats, durations and targets the engine sets.
Targets are the Athlete's own: watts from their threshold power, a pace from their threshold pace and a heart rate from their threshold heart rate, named by the Zone of theirs each falls in.
A Sport without a Threshold gets Workouts by feel.
Training Load is on the scale Intervals.icu uses, so a planned Week compares with a recorded one.

### Strength Exercises

Strength is planned for economy and durability: in the meta-analysis by Lauersen and others (2014) it cut sports injuries to about a third.
The Exercises live in [`@repo/strength`](../../../packages/strength/README.md), since the phone changes them by the same rules.
Each has a key that never changes and its Hevy ID.

- **A weight comes only from what the Athlete lifted**, leaving two reps in reserve and never more than their heaviest set.
  Without history the Workout gives a cue rather than a number, since an invented weight could be far too heavy.
- **A dumbbell's weight is for each dumbbell**, as Hevy records it.
- **Versions stored before engine 1.3.0 hold Exercises as text**, so read them through `exercisesOf`.

### Full-body strength

An Athlete whose Strength Focus is full body gets a push, a pull and, in the longer sessions, a press, in place of the calf raises and split squats.
The squat, deadlift and single-leg work stay, since they carry the running and cycling economy.

### Changing one Workout's Exercises

The Athlete can ask the Coach to swap, add or take out Exercises of one strength Workout, which `withExercises` drafts.

- **The engine prescribes, not the Coach**: each new Exercise's sets, reps, rest and weight.
- **The Workout keeps its day, minutes and Training Load**, so nothing else in its Week moves.
- **An exercise from the Athlete's Hevy list is sized from its closest catalogue Exercise**, by `closestExercise`: by how it is counted, then muscle group, part of the body, weight and equipment.
  It never takes each side from it, which Hevy's list does not say.

## Checking a change

A change to part of a plan, a [Proposal](../contexts/planning/README.md#proposals), is offered only once `checkChange` finds it breaks no rule: the load limit and hours, how long a run gets, hard days apart, the Athlete's days and gym, Interruptions, Restrictions and the easy restart.

- **It judges only what the change breaks**, so a Version an older engine made, which may break a rule kept now, never blocks every change to it.
- **A Week already over its load limit or hours may not grow.**
- **No plan the engine makes breaks one.**
  Test: `makes a plan its own checks find nothing wrong with, so a change is judged only by what it breaks`.

### Building back gradually

Easing one Week can leave the next one ramping faster than the load limit allows, since it was planned from the higher base.
Such a change is never refused for that: `buildBackGradually` trims the later Weeks instead, and never the Workouts the change itself set.
A shortened long run likewise shortens the later runs now over 10% longer, and a run TrainWise itself drafts is shortened rather than its offer refused.

## Changing a strength Workout by hand

An Athlete with Hevy may change a strength Workout's sets, reps and Exercises on the phone, offline, as [Planning](../contexts/planning/README.md#changing-a-strength-workout-by-hand) stores it.
The rules live in [`@repo/strength`](../../../packages/strength/README.md), so the phone and the server judge a change alike.

- **More work must fit the Week's load limit**, less what is already done; less work is always allowed.
- **The change is no Version.**
  The engine never sees it, and a Draft that plans the Workout's Exercises otherwise drops it.

## Liked and avoided exercises

In every strength Workout planned, eased or offered, a liked exercise takes the place of the one it is closest to, and an avoided one is never planned.
An avoided one is replaced by the closest that is not avoided and needs no gym the Athlete lacks, or left out.
An Athlete may like at most the places of a session, five with a lower-body Strength Focus and six with a full-body one, which planning checks (`MOST_LIKES`).

## Changing a Workout by hand

When a Workout does not fit the day, the Athlete can move, swap, shorten or ease it, and TrainWise offers only the ways the engine has checked.

- **Nothing lands on today or before it**, since today's Workout may already be done.
- **An option that breaks a rule carries the rule**, so the app can show why it is left out.
- **The Coach's options stay inside the Workout's Week.**
  By hand on the phone a Workout may also move into the next Week or back, by the same rules.
- **A move onto a day that has a Workout is a `share`**, so the app can ask whether to swap them or keep both.

## Scenarios

An Athlete asking "what if?" gets an answer the engine planned, never a guess: `planScenario` plans the what-if on a copy of their inputs with the same `planSeason`.

- **The load limit still holds**, so where Training Load rather than hours sets how much they train, more of one Sport means less of the other.
- **Less volume never compounds**, since the level each Week grows from stays the usual one.
- **What no input of the Athlete says is a `WhatIf`**, which a Version never holds.

## Spotting a moved Threshold

Workouts are set from the Athlete's Thresholds, so one left behind by their fitness sets every Workout too easy or too hard.
`likelyThresholds` spots one that has likely moved, so planning can [propose it](../contexts/planning/README.md#threshold-proposals); it never changes one itself, and never from one ordinary Activity.

- **A ride's power comes from its best 20 minutes, a run's pace from what it held at the threshold heart rate.**
- **Heart-rate drift is left out.**
  Late in a tempo run, a long run or a race, heart rate reaches the threshold at a slower pace, the commonest false sign of a slower Threshold, so a drifted run never shows one.
- **A hard Threshold Test decides alone**, either way.
  Hard means that its heart rate averaged at least 95% of the threshold heart rate (`TEST_HEART_RATE_SHARE`); any other counts as an ordinary Activity.

## Offering a Threshold Test

A Threshold set long ago and not shown since may be far from where the Athlete is, and spotting a move needs hard efforts they may not be doing.
`thresholdTests` offers a test in place of a hard session within two weeks, as a [Proposal](../contexts/planning/README.md#threshold-tests).

- **Only in a Base or Build Week without a Goal Event**, so never in Peak, Taper or a race's Week.
- **Never while a Restriction covers any day up to it, or on a morning Readiness says to ease off.**
  Readiness is judged on the morning of the offer, not again on the test's day, when [an easier day](#an-easier-day) makes its own offer.
- **It is longer and harder than the session it replaces**, so the Week's later easy sessions may be shortened to make room, and the Proposal shows them too.
- **It sets no targets**, since the Athlete holds it as hard as they can and the old Threshold is the one in doubt.

## Race Week

In the seven days before an A or B Goal Event, and on the day, the Athlete gets a Pacing Plan for each Target, what is left of the Taper and a Fuelling Checklist.
`raceWeeks` works them out from the plan, the Goal Events, the Thresholds and what limits the day, with no Forecast, so any Athlete with a Season Plan gets one.

- **What limits the day comes first**, read as it is now, even before the plan has caught up.
  Time off means no Race Week.
  Pain keeps it but asks whether they still race and leaves out the stretch Target, so TrainWise never pushes them towards a faster time.
- **A moved Goal Event waits** for a plan on its new day, so no Taper is built for the old one.
- **A run is paced evenly**, and a ride by the most effort for each stretch of hours, held back at the start.
- **The engine cannot tell whether a ride's cap reaches a time Target.**
- **Fuelling is worded as things to do**, with no weighing and no calorie counting.
  It is general endurance guidance, never medical or dietary advice, and the app says so.

Weather, the course's profile and the Athlete's own fuelling history are left out.

## Fuelling a Workout

A long run or ride is where the gut learns to take carbohydrate, so race day never asks for something the Athlete has not practised.
`workoutFuelling` reads the same table as the Fuelling Checklist, for a run or ride over an hour.

## Recovering from a race

The days after an A or B Goal Event should recover from the race the Athlete ran, not the one planned, since a marathon run in five hours costs more than one run in three.
`recoverFromRace` sizes the easy days, and after a run the days without running, to how long it took.

- **It only touches the race's Sport.**
  Strength and the other Sport stay, since easy riding is the usual recovery from a marathon.
- **A later Goal Event and its Taper stay**, so two close Goal Events keep what the plan traded between them.

## Forecasting a Goal Event

An Athlete wants to know what they could do at a Goal Event today, and on the day if training goes as planned.
`forecastGoalEvent` answers with a range and how sure it is, never one number, since a Forecast must never read as a promise.

- **A run** scales the Athlete's recent hard efforts to the distance with Riegel's formula, a climb costing ten times its metres on the flat.
- **A ride** takes the threshold power they can hold for that long over the course, with Martin and others' model of cycling power.
- **One or two exceptional days never set it**: the third fastest day does.
- **A course type stands for a band of climbing**, and the Forecast widens by the whole band, so it is never as sure as the exact climbing, which outweighs it.
- **A race counts as how they race against how they train**, never as an effort too, so it is not counted twice.
- **The plan moves the result only a little**, so a Forecast never promises more than the evidence shows.
- **While the longest session falls short, a Target is at most possible**, since the distance itself is in doubt.
- **Past what the models reach there is no range**: a run past the marathon, or a ride likely to take over six hours.
- **What is missing is a gap with an improvement**, rather than a guess.

The weather, the course's exact profile and the gain a taper brings are left out.

### Strong Point and Limiter

Each Forecast also carries what most helps the Athlete towards the Goal Event, and what holds them back most with what would help.
The engine judges them, so the Coach explains them rather than inventing them, and every screen reads the same judgement.

- **Four things are weighed, each against what the Goal Event needs**: the longest session, the Threshold against the Target's time, heart-rate drift over long sessions, and the Kept Weeks of the Phase.
- **The Limiter is the one furthest below, the Strong Point the one furthest above.**
  Setting the margins side by side as shares is our choice, unsourced: a long run 20% short outweighs a drift 3% over its bar.
- **Nothing is judged until three Weeks of the plan are**, and until then the app says what it waits for.

## Readiness

Each morning an Athlete wants to know whether to push or ease off, and why.
`judgeReadiness` answers with one of three words, `ready`, `go-easier` or `easy-only`, never a score, and with every part that led to it: sleep, resting heart rate, HRV, Form and the answers to a Check-in.

- **It only ever eases.**
  It changes no plan itself, and what it offers is checked like any change, so it never overrides a safety rule.
- **It names no illness.** A sign that holds for days says to ease off, and to take time off if they feel unwell.
- **Each part is set against the Athlete's own Usual Range**, and only the worse side counts, so a long night never counts against them.
- **One source a part**, the one that can judge, then Intervals.icu; another that truly disagrees is a note and never changes the word.
- **One sign alone is not enough**, unless it is far off or has held for days.
- **How the Athlete feels confirms what was measured, and never decides alone.**
- **With too little to judge there is no word**, never a guess, and a missing part never reads as a bad one.

## Asking a Check-in

Most mornings what was measured says enough, so TrainWise asks nothing.
`checkInFor` asks only when an answer could change today's word, on a day it matters; the [`wellness`](../contexts/wellness/README.md#check-ins) context keeps each decision, so it is made once a day.

- **Only with a hard or long Workout today**, since an easy one is easy whatever the answer.
- **Never on a Goal Event's day**, which the Athlete races whatever the morning says, or under a Restriction, which already keeps today easy.
- **Only the questions about a part measured off**, since an answer never stands in for a missing one.
- **It never asks about an illness**, only how they feel against how they usually do.

## An easier day

When Readiness says to ease off, `easierDay` makes today's hard or long Workout easier, so the Athlete neither pushes through it nor skips it without a word, as a [Proposal](../contexts/planning/README.md#easier-days).

- **It is made easier, or else shortened, or as a last resort swapped** with a later easy one, so it still happens.
- **Today never gets harder.**
  `keepsTodayNoHarder` is the one rule both this and the planning context keep.

## Noticing what the Athlete should know

TrainWise tells the Athlete what it notices before they ask, without telling them the same thing every day.
`noticeInsights` answers what it notices today; it remembers nothing, and the [`coaching`](../contexts/coaching/README.md#insights) context keeps each Insight raised once until it is no longer noticed.

| Insight                   | Noticed when                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `fatigue-rising`          | Fatigue rose at the end of each of the last 4 finished Weeks, and by a tenth in all                                        |
| `threshold-moved`         | A Threshold has [likely moved](#spotting-a-moved-threshold)                                                                |
| `forecast-drifting`       | A Goal Event's likely result is 2% slower than four weeks before, and now misses a time Target                             |
| `missed-workouts-pattern` | 3 Workouts or more were missed on one weekday in 28 days, at least half of all missed                                      |
| `low-readiness-mornings`  | 3 mornings in a row were judged below ready                                                                                |
| `race-recap`              | An A or B Goal Event was raced in the last 7 days                                                                          |
| `next-goal-event`         | Recovery from the last race has ended with no Goal Event ahead                                                             |
| `more-availability`       | An offer of [more Availability](../contexts/planning/README.md#more-availability) waits, after two Weeks over 120% of plan |
| `threshold-test`          | A [Threshold Test](#offering-a-threshold-test) waits                                                                       |
| `threshold-up`            | The Athlete approved a higher Threshold in the last 7 days                                                                 |
| `forecast-reached-target` | A Forecast reaches a time Target for the first time                                                                        |
| `forecast-narrowed`       | A Forecast for today is 2 points narrower than in any week before                                                          |
| `milestone-reached`       | The plan's first longest run or ride was done in full                                                                      |
| `phase-completed`         | A Phase other than a Taper ended, with a Workout done in its last Week                                                     |
| `new-best`                | A Best Effort beats every one of the year before it                                                                        |

- **The last six are Wins**: progress the Athlete made, never how much they trained.
  A race recap is not one, since a race can go badly.
- **A race recap comes the day after**, when an Athlete is most likely to stop.
- **An effort no person has managed never counts as a best**, by the fixed limits of `PLAUSIBLE_BEST`, and neither does one the Athlete [hid](../contexts/training/README.md#hidden-bests).
- **The app words them, and the Coach does not**, as with everything else the engine says.
- **They have no golden file**: the [simulated seasons](../simulation/README.md#checking-a-season) write each rule's limits out again, so a changed rule fails there.
  The two about races are only in `insights.spec.ts`, since no simulated season recaps a race yet.

## Why each Workout

Every Workout says what it trains, why it is on its day, and why it is as hard and as long as it is, so the app and the Coach can explain it without guessing.
Each reason is a code in [`reasons.ts`](reasons.ts), which the Coach's instructions read, so a code without a meaning does not compile.

- **A reason never changes after the fact**, since the Version stores it with the plan.
- **It names a Goal Event or an Interruption by ID, never by name**, so it carries no more of the Athlete's data than the plan does.
- **A Week that would hold strength but has none gives one reason why, the real cause first.**
  Test: `says why a Week that would hold strength has none, with one reason that is true, unless it is fully off`.
- **Once a Proposal changes a Week**, `weekReasonsAfterChange` keeps only the reasons for what the Week aims for, not those for what it held.
- **Old Versions keep their old codes**, such as `strength-needs-gym`.

## Limits

These are the numbers an Athlete notices.
The ones the owner decided are under [Owner choices](#owner-choices); every other one here and in the code is a default, chosen conservatively, and within what its source gives where it has one.
A number whose comment names no source is our own choice.
A default stands until the owner revisits it, and a change to one goes through the [golden scenarios](#golden-scenarios).

| What the Athlete notices                  | The limit                                                                                       | Held by                                               |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| How fast the weeks grow                   | 7% a Week, never over 10% above the busiest of the last four                                    | `GROWTH`, `RAMP_CAP`                                  |
| The lighter week                          | Every 4th, at 65%                                                                               | `RECOVERY_WEEK_EVERY`, `WEEK_SHARE`                   |
| Hard sessions a week                      | 1 or 2, and 1 below 4 hours a week                                                              | `hardSessionsWanted`, `FEW_HOURS`                     |
| How long a long run gets                  | 90 minutes for a 10 km, 120 for a half marathon, 180 for a marathon                             | `longMostMinutes`                                     |
| How fast a run gets longer                | At most 10% over the longest of the last 30 days, from 30 minutes                               | `RUN_GROWTH_PERCENT`, `RUN_WINDOW_DAYS`               |
| The long run in Peak                      | 90 minutes for a half marathon, 135 for a marathon, where the hours allow                       | `LONG_ENOUGH_SHARE`                                   |
| How long a long ride gets                 | 210 minutes, or 330 for 150 km or more                                                          | `longMostMinutes`                                     |
| The shortest long session                 | 50 minutes running, 90 riding                                                                   | `LONG_LEAST_MINUTES`                                  |
| How long an easy session is               | 30 to 75 minutes running, 30 to 120 riding                                                      | `EASY_LEAST_MINUTES`, `EASY_MOST_MINUTES`             |
| Time split between two Sports             | 60 to 40 when both have a Goal Event, else 75 to 25                                             | `OTHER_SHARE_WITH_EVENT`, `OTHER_SHARE_WITHOUT_EVENT` |
| A season without a Goal Event             | 12 Weeks of Base                                                                                | `NO_GOAL_EVENT_WEEKS`                                 |
| The day before a Goal Event               | Easy, at most 40 minutes                                                                        | `DAY_BEFORE_EVENT_MOST_MINUTES`                       |
| Easy days around a race                   | The 2 days before an A or B and the day before a C, then 3 days after an A and 1 after a B or C | `easyAfter` in `calendar.ts`                          |
| No running after a race                   | 7 days after a marathon, 4 after a half marathon, 2 after a shorter race, 1 after any C race    | `runningRestAfter`                                    |
| Where training restarts after time off    | 90% after up to 3 days, 80% to 7, 70% to 14, 60% to 28, then 50%                                | `restartFactor`                                       |
| A day under `no-running`                  | At most 45 minutes of easy cycling                                                              | `RESTRICTED_MOST_MINUTES`                             |
| A Workout shortened by hand               | To two thirds, and by at least 5 minutes                                                        | `SHORTENED_SHARE`, `LEAST_CUT_MINUTES`                |
| Exercises in a strength Workout           | At most 6                                                                                       | `MOST_EXERCISES`                                      |
| Weights planned                           | Two reps in reserve, in steps of 2.5 kg                                                         | `REPS_IN_RESERVE`, `WEIGHT_STEP_KG`                   |
| Fewer hours in a what-if                  | No lower than 1 a week                                                                          | `LEAST_HOURS`                                         |
| A new Threshold proposed                  | 3 days within 42, each 3% past it                                                               | `AGREEING_DAYS`, `SMALLEST_MOVE`                      |
| A Threshold Test offered                  | After 42 days, at most once in 42, within the next 14                                           | `TEST_EVERY_DAYS`, `TEST_WITHIN_DAYS`                 |
| Race Week                                 | From 7 days before                                                                              | `RACE_WEEK_DAYS`                                      |
| Carbohydrate during                       | 30 to 60 g an hour past 60 minutes, 60 to 90 past 150                                           | `CARBOHYDRATE`                                        |
| Drinking during                           | 400 to 800 ml an hour past 60 minutes, to thirst                                                | `FLUID_MILLILITRES`                                   |
| Easy days after a race                    | 4 for each hour run, 1.5 for each hour ridden, from 2 to 28                                     | `RECOVERY_DAYS_PER_HOUR`                              |
| Readiness needs before it judges          | 14 of the last 42 days                                                                          | `LEAST_USUAL_DAYS`, `USUAL_RANGE_DAYS`                |
| A resting heart rate or HRV that has held | 3 days in a row                                                                                 | `HELD_DAYS`                                           |
| Two sources that disagree                 | Over an hour of sleep or 5 beats a minute                                                       | `DISAGREEING`                                         |

## Owner choices

The owner decided these: ask before changing one.

- One hard session a Week in Base and two in Build, Peak and Taper, to keep most of the Week easy (`hardSessionsWanted`).
- Two Sports take turns at threshold and VO2max in Build's loading Weeks, so each gets both: `gives two Sports one threshold and one VO2max session in a loading Week of Build, swapped the next, or threshold in both`.
- One opener in a Goal Event's Week: `puts the opener before the Goal Event in its Week, and none after it`.
- At most one hard session a Week below 4 hours (`FEW_HOURS`).
- No Week over 10% above the busiest of the last four, to stay well inside what the sources tie to injury (`RAMP_CAP`).
- No run over 10% longer than the longest of the 30 days before it, in minutes, races left out (`RUN_GROWTH_PERCENT`).
- The long run grows towards an A half marathon or marathon, up to half of the Week's running (`GROWN_LONG_RUN_MOST_SHARE`).
- Growth of 7% a Week, under the limit so rounding never meets it (`GROWTH` in `rules.ts`).
- Three loading Weeks to one recovery Week (`RECOVERY_WEEK_EVERY`), at 65% (`WEEK_SHARE`).
- Two easy hours always allowed, so a restart is never stuck at zero (`FLOOR_LOAD`).
- What each Restriction plans (`RESTRICTED_SPORTS`), and how training returns after time off (`restartDays`, `restartFactor`).
- No strength under any Restriction, since the engine cannot know which part of the body is hurt (`dayRule`).
- At most 45 minutes under `no-running` and `easy-cycling-only` (`RESTRICTED_MOST_MINUTES`).
- One session a day under every Restriction: `keeps easy sessions their usual length under easy-only, one a day even on a double day`.
- A Restriction brings in a Sport the Athlete has no history in only when it rules out all of theirs: `plans easy cycling for a runner who never rides, under no-running, and says why`.
- The season is anchored on Goal Events (`anchorsOf`).
- Two A Goal Events too close are planned and the trade-off shown, rather than refused: `shows the trade-off rather than refusing when two A Goal Events are too close to recover and taper between`.
- No running in the days after a running race (`runningRestAfter`).
- Hard sessions hold at most 40% of a Week's target (`HARD_MOST_LOAD_SHARE`).
- The approved number of hard sessions comes first, by shortening them: `keeps the approved hard sessions under the 40% cap by shortening them, dropping one only when its shortest form does not fit`.
- A long session is a key day when spacing hard days: `plans no hard session the day after a long one, across Sports and Weeks`.
- Strength goes the day before a long session when no other day is free, rather than none: `puts strength before a long session when no other day is free, and never says a Week that turned it back had no room`.
- Strength never goes the day before a hard session or a Goal Event: `keeps strength off the day before a hard session or a Goal Event, across the end of a Week too`.
- Strength before a long session never costs a long or hard session, or more than 5% of the Week's Training Load (`FALLBACK_LEAST_LOAD_SHARE`).
- Strength takes a day the hard-share limit freed by the same rule (`withStrength`).
- Strength is never a Week's only Workout where riding or running could have that time: `gives riding or running the only time a Week has, where strength would otherwise stand alone, and counts a race as that time`.
- Strength stands alone when the Week's target is below one easy session, since that beats nothing (`chosenFill`).
- No Goal Event is planned inside an Interruption: `plans no Goal Event inside an Interruption, and names the trade-off so the Athlete can move or drop it`.
- A race inside a Pain Report's Restriction alone stays in the plan, for the Athlete to confirm (`racesThrough`).
- No long session before a B race in its Week, since the race is that Week's long effort: `plans no long session before a B race in its Week, since the race is that Week’s long effort`.
- Busy time off resumes as normal, with 3 easy days only when the Athlete asks: `resumes training straight after busy time off, unless the Athlete asked to ease back in`.
- A change that only takes load away is never refused for a later Week's load limit; the later Weeks are trimmed instead (`buildBackGradually`).
- A Threshold has moved once 3 days show it (`AGREEING_DAYS`), so one good day never does.
- Those days fall within the last 42 (`THRESHOLD_WINDOW_DAYS`) and since the Threshold was last set: `counts only what was done since the Threshold was set, in the last six weeks`.
- Each of those days shows it at least 3% past where it is (`SMALLEST_MOVE`).
- The new Threshold is the third strongest day's, so two exceptional days never set it: `proposes the third best day of several, with the Activities and Zones it moves`.
- TrainWise is highly sure from 5 days (`SURE_DAYS`).
- A ride points to 95% of its best 20 minutes, as Coggan and Allen give it (`SHARE_OF_20_MINUTES`).
- A run counts once it held the threshold heart rate for 10 minutes (`HELD_SECONDS`).
- Threshold power only ever moves up, since an easy ride says nothing of a lower one; a hard Threshold Test decides alone (`estimateOf`).
- Thresholds stand in for recent easy and long efforts when pacing a run to finish (`FINISHING` in `race-week.ts`).
- One far-short night alone stays `ready`: `stays ready after one far-short night alone`.

## Golden scenarios

The seasons of made-up athletes, the Synthetic Athletes of [`domain/simulation`](../simulation/README.md), run through the engine on every change, and each answer is compared with the text a reviewer last approved.
Their inputs are frozen in `golden/inputs/`, so a change to the simulator never changes a golden file; `golden/scenarios.ts` says what each season tests.

A change that alters any decision fails until it is approved:

1. Run `pnpm --filter backend tests domain/engine -u`, which rewrites the golden files.
2. Read their diff: it shows each changed Workout, Week and reason, line by line.
3. Bump `ENGINE_VERSION` in `version.ts` and add the new version's fingerprint, which the failing test prints, to `golden/fingerprints.json`.
4. Commit the files, the version and the fingerprint together, so the reviewer approves the change in the diff.

- **A changed decision never ships under an old version.**
  CI also checks, in `.github/scripts/engine-fingerprints.sh`, that every version `master` holds keeps its fingerprint.
- **The fingerprint covers `golden/plans/` only.**
  Workout Options, easier days and Race Weeks have golden files too, which need the diff read but no new version.
- **A changed Workout Option still needs a new run of [the Coach's eval](../contexts/coaching/README.md#scoring-the-coach)**, since the Coach reads them.
- **Run `golden/freeze-forecasts.ts` or `golden/freeze-readiness.ts` only to change the frozen data on purpose.**
- **CI never writes a golden file**, so a missing one fails there too.

## Tests

All are unit tests, with no database, through what `index.ts` offers.
`properties.spec.ts` checks the rules on random inputs, with a fixed seed in CI.
For a wider search, or a seed a failure printed, run it with `ENGINE_SEED`:

```sh
ENGINE_SEED=random pnpm --filter backend tests domain/engine/properties.spec.ts
```

## What it leaves out

- Storing a plan, which [`planning`](../contexts/planning/README.md#season-plans) does, sending Workouts anywhere, and any screen.
- Adapting to what happened beyond Missed Workouts, pain, races, Readiness and Thresholds.
- Recovery days from Availability, which the athletes context does not hold yet.
- A strength or hard session done the day before the plan starts, so its first Monday may follow one.
- Choosing Exercises beyond the gym, the Strength Focus, and what the Athlete likes, avoids or asks for.
  A weight grows only as the history does, and a bodyweight Exercise only between Phases.

Left out on purpose until new evidence says otherwise, for running:

- Sprints and strides: sprints helped only in small trials that also cut volume, and strides have no trial.
- Hill repeats: one trial of 20 runners, and the engine knows no terrain.
- Two threshold sessions on one day: an elite practice with one four-week trial, and more hard sessions than the owner chose.
- Cues on cadence or form: only weakly linked with running economy.

And for cycling:

- Repeats of 30 seconds: two small trials from one laboratory, and a `Step` is whole minutes.
- Low-cadence work: a review of seven studies found no strong evidence.
- Over-unders: no trial was found.

## Sources

The sources set the shape, and the exact numbers are our choices within the ranges they give.

- Abbiss and Laursen (2008), "Describing and understanding pacing strategies during athletic competition", _Sports Medicine_.
- Bompa and Haff, _Periodization: Theory and Methodology of Training_.
- Bosquet, Montpetit, Arvisais and Mujika (2007), "Effects of tapering on performance: a meta-analysis", _Medicine and Science in Sports and Exercise_.
- Coggan and Allen, _Training and Racing with a Power Meter_.
- Currier and others (2026), "American College of Sports Medicine position stand: resistance training prescription for muscle function, hypertrophy, and physical performance in healthy adults: an overview of reviews", _Medicine and Science in Sports and Exercise_.
- Daniels, _Daniels' Running Formula_.
- Epley (1985), _Boyd Epley Workout_, the source of the one-repetition maximum estimate.
- Fokkema and others (2020), "Training for a (half-)marathon: training volume and longest endurance run related to performance and running injuries", _Scandinavian Journal of Medicine and Science in Sports_.
- Frandsen and others (2025), "How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study", _British Journal of Sports Medicine_.
  One observational cohort, so the limit is a caution and not proof.
- Friel, _The Cyclist's Training Bible_.
- Gabbett (2016), "The training-injury prevention paradox: should athletes be training smarter and harder?", _British Journal of Sports Medicine_.
- Helgerud and others (2007), "Aerobic high-intensity intervals improve VO2max more than moderate training", _Medicine and Science in Sports and Exercise_.
- Helms, Cronin, Storey and Zourdos (2016), "Application of the repetitions in reserve-based rating of perceived exertion scale for resistance training", _Strength and Conditioning Journal_.
- Jeukendrup (2014), "A step towards personalized sports nutrition: carbohydrate intake during exercise", _Sports Medicine_.
- Kenneally, Casado and Santos-Concejero (2018), "The effect of periodization and training intensity distribution on middle- and long-distance running performance: a systematic review", _International Journal of Sports Physiology and Performance_.
- Lauersen, Bertelsen and Andersen (2014), "The effectiveness of exercise interventions to prevent sports injuries: a systematic review and meta-analysis of randomised controlled trials", _British Journal of Sports Medicine_.
- Martin, Milliken, Cobb, McFadden and Coggan (1998), "Validation of a mathematical model for road cycling power", _Journal of Applied Biomechanics_.
- Mujika and Padilla (2003), "Scientific bases for precompetition tapering strategies", _Medicine and Science in Sports and Exercise_.
- Nielsen and others (2014), "Excessive progression in weekly running distance and risk of running-related injuries", _Journal of Orthopaedic and Sports Physical Therapy_.
- Pfitzinger and Douglas, _Advanced Marathoning_.
- Plews, Laursen, Stanley, Kilding and Buchheit (2013), "Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring", _Sports Medicine_.
- Riegel (1981), "Athletic records and human endurance", _American Scientist_.
- Rønnestad and Mujika (2014), "Optimizing strength training for running and cycling endurance performance: a review", _Scandinavian Journal of Medicine and Science in Sports_.
- Saunders and others (2006), "Short-term plyometric training improves running economy in highly trained middle and long distance runners", _Journal of Strength and Conditioning Research_.
- Sawka and others (2007), "American College of Sports Medicine position stand: exercise and fluid replacement", _Medicine and Science in Sports and Exercise_.
- Schoenfeld, Grgic, Ogborn and Krieger (2017), "Strength and hypertrophy adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis", _Journal of Strength and Conditioning Research_.
- Schoenmakers and others (2026), "Time spent at or near VO2max during high-intensity interval training - a systematic review and meta-analysis", _BMC Sports Science, Medicine and Rehabilitation_.
- Seiler and Kjerland (2006), "Quantifying training intensity distribution in elite endurance athletes: is there evidence for an 'optimal' distribution?", _Scandinavian Journal of Medicine and Science in Sports_.
- Seiler, Jøranson, Olesen and Hetlelid (2013), "Adaptations to aerobic interval training: interactive effects of exercise intensity and total work duration", _Scandinavian Journal of Medicine and Science in Sports_.
- Spurrs, Murphy and Watsford (2003), "The effect of plyometric training on distance running performance", _European Journal of Applied Physiology_.
- Stöggl and Sperlich (2014), "Polarized training has greater impact on key endurance variables than threshold, high intensity, or high volume training", _Frontiers in Physiology_.
- Sylta and others (2016), "The effect of different high-intensity periodization models on endurance adaptations", _Medicine and Science in Sports and Exercise_.
- Thomas, Erdman and Burke (2016), "American College of Sports Medicine joint position statement: nutrition and athletic performance", _Medicine and Science in Sports and Exercise_.
