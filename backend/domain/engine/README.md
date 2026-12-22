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
- The second Sport's long session does not grow towards its own Goal Event.
  That would change nothing: on the hours of the golden Athletes its share, not its cap, sets its length.
- What it costs shows in each Goal Event's [Forecast](#forecasting-a-goal-event), as `gives-way`.

`recoveryBetween` in `season.ts` gives the reasons.

## Filling a Week

A Week's target Training Load comes from the training level: the load of the last full loading Week, or the average of the four weeks before the plan.
Then `week.ts` places the sessions that matter most first.

1. **Long sessions**, on the weekend where the Athlete has it: the long ride on Saturday and the long run on Sunday.
2. **Hard sessions**, kept a day apart from each other, from the day after a long session and from Goal Events, across both Sports and the end of a Week.
3. **Strength**, once a Week, on a hard day with room for two, which keeps hard days hard, or an easy day away from the days that matter.
4. **Easy sessions**, spread over the days left.
5. **Mobility**, last.

- **Most of a Week stays easy**, near the 80 to 20 split of easy to hard that Seiler and Kjerland (2006) found in elite endurance athletes.
- **A Week gives up a session rather than its rules**, and says which and why.
  A long session too short to be one is left out, and hard sessions that do not fit are shortened before one is dropped.
- **Hard sessions come before strength across a Week's edge too.**
  Weeks are filled one at a time, so strength stays off a Sunday when the next Monday may be hard, unless no other day takes it.
- **Strength gives way in this order:** first keeping off the day before a long session, then strength itself.
  It never costs the Week a long or hard session, or its only riding and running.
- **A race counts as riding or running**, so a race Week keeps its strength.
- **A Week with a day the Athlete trains never ends empty without a word**: it keeps one easy session, or says what left no room.
- **Reasons are checked once the Week is done**, so each says what the Week ends with.

### Mobility

- **It never takes time from riding, running or strength**, and the Week's other Workouts are exactly those it holds without mobility.
- **It goes on a rest day, or else after an easy session**, never beside a hard, long or strength session or on a Goal Event's day.
  A second session on a day for mobility needs no double day.
- **The Week's Training Load leaves it out**, so it never moves the training level or the load limit.
- **A missed one is not worth a Proposal**, so [`planning`](../contexts/planning/README.md) drafts none.

An Athlete whose hours are already full gets it only in their lighter Weeks.

## The load limit

No Week holds more Training Load than 10% above the busiest of the four before it, well inside what the sources tie to injury (`RAMP_CAP`).
A loading Week aims for 7% more, so the limit is a ceiling and not the target.

- **Any Week may hold two easy hours**, so a restart from nothing is never stuck at zero.
- **What the Athlete already did in the Week the plan starts counts towards its limit**, but not in the Week's own Training Load, so its load and its minutes describe the same Workouts.
- **A Goal Event's own Training Load is left out**, until the engine can estimate it.

## Interruptions and Restrictions

No Goal Event or Target overrides an Interruption or its Restriction.

- **Time off plans nothing**, unless it names Sports Still Possible or carries a Restriction.
  Time off until cleared plans nothing to the end of the plan, whatever it allows.
- **A Goal Event inside time off is left out**, and the plan names it so the Athlete can move or drop it.
- **Sports Still Possible** are for an Athlete who is healthy but away or without their bike.
  They keep hard and long sessions and strength in those Sports, and the days do not count as time off.
  Each Sport grows at most 10% over its own busiest recent Week, and the missing Sport's load is dropped rather than piled onto the others.
  The Weeks after grow from what the Week would have held without the time off, so nothing missed is made up.
- **A Restriction plans easy sessions only**, one a day, with no long session and no strength, since the engine cannot know which part of the body is hurt.
  `no-running` and `easy-cycling-only` allow at most 45 minutes of easy cycling a day.
  It may plan a Sport the Athlete never trains when it rules out all of theirs, such as easy cycling for a runner.
- **Two that overlap both hold.**
- **Training restarts easy.**
  An illness, injury or surgery is followed by 7 easy days without long sessions or strength, and a holiday or travel of 3 days or more by 3 easy days.
  Busy time off resumes as normal, unless the Athlete asks to ease back in.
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
  The other later easy sessions are shortened to make room.
- **It still stands on its day**, so a hard session placed after it keeps a day apart from it, as it would from one done.

## Workout Templates

Every Workout comes from a proven structure in `templates.ts`, whose repeats, durations and targets the engine sets.
A hard session grows through its Phase from the fewest repeats to the most.
Targets are the Athlete's own: watts from their threshold power, a pace from their threshold pace and a heart rate from their threshold heart rate, named by the Zone of theirs each falls in.
A Sport without a Threshold gets Workouts by feel.
Training Load is on the scale Intervals.icu uses, so a planned Week compares with a recorded one.

### Strength Exercises

Strength is planned for the economy and durability it brings: in the meta-analysis by Lauersen and others (2014) it cut sports injuries to about a third.
The Exercises live in [`@repo/strength`](../../../packages/strength/README.md), since the phone changes them by the same rules.
Each has a key that never changes and its Hevy ID, so sending it to Hevy needs no guessing.

- **A weight comes only from what the Athlete lifted**, leaving two reps in reserve and never more than their heaviest set.
  Without history the Workout gives a cue rather than a number, since an invented weight could be far too heavy.
- **Hevy has no field for each side**, so an Exercise done on each side must say so in its notes or its reps.
- **A dumbbell's weight is for each dumbbell**, as Hevy records it.
- **Versions stored before engine 1.3.0 hold Exercises as text**, so read them through `exercisesOf`.

### Full-body strength

An Athlete whose Strength Focus is full body gets a push, a pull and, in the longer sessions, a press, in place of the calf raises and split squats.
The squat, deadlift and single-leg work stay, since they carry the running and cycling economy.
The choice of those three is ours: one movement each way covers the upper body in the time a lower-body accessory took.
Each template keeps its lower-body twin's minutes, days and Training Load, so only what the session holds changes.

### Changing one Workout's Exercises

The Athlete can ask the Coach to swap, add or take out Exercises of one strength Workout, which `withExercises` drafts.

- **The engine prescribes, not the Coach**: each new Exercise's sets, reps, rest and weight.
- **The Workout keeps its day, minutes and Training Load**, so nothing else in its Week moves.
- **An exercise from the Athlete's Hevy list is sized from its closest catalogue Exercise**, by `closestExercise`: by how it is counted, then muscle group, part of the body, weight and equipment.
  It never takes each side from it, which Hevy's list does not say.
- **A cardio exercise or one counted in distance is refused**, so a treadmill is never offered for a strength session.

## Checking a change

A change to part of a plan, a [Proposal](../contexts/planning/README.md#proposals), is offered only once `checkChange` finds it breaks no rule: the load limit and hours, hard days apart, the Athlete's days and gym, Interruptions, Restrictions and the easy restart.

- **It judges only what the change breaks**, so a Version an older engine made, which may break a rule kept now, never blocks every change to it.
- **A Week already over its load limit or hours may not grow.**
- **No plan the engine makes breaks one.**
  Test: `makes a plan its own checks find nothing wrong with, so a change is judged only by what it breaks`.

### Building back gradually

Easing one Week can leave the next one ramping faster than the load limit allows, since it was planned from the higher base.
Such a change is never refused for that: `buildBackGradually` trims the later Weeks instead, and never the Workouts the change itself set.
The planning context adds those trims to every Proposal it drafts.

## Changing a strength Workout by hand

An Athlete with Hevy may change a strength Workout's sets, reps and Exercises on the phone, offline, as [Planning](../contexts/planning/README.md#changing-a-strength-workout-by-hand) stores it.
The rules live in [`@repo/strength`](../../../packages/strength/README.md), so the phone and the server judge a change alike.

- **Sets and reps stay within each Exercise's range**, in `ranges.ts`.
- **A swap is sized as the engine sizes one.**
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
- **The engine checks a Week's hours, never one day's**, so no day is refused for being too short.

## Scenarios

An Athlete asking "what if?" gets an answer the engine planned, never a guess: `planScenario` plans the what-if on a copy of their inputs with the same `planSeason`.
They can explore more or fewer hours of a Sport, a missed week, another Priority, another strength session, less volume, or another Strength Focus.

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
  One that finds the Threshold where it is counts as setting it that day, which keeps it from going stale and which a Forecast counts as its age.

Running power, and a first Threshold for a Sport without one, are left out until something needs them.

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
  The Forecast's power-to-speed model could do that in a later change.
- **Fuelling is worded as things to do**, with no weighing and no calorie counting.
  It is general endurance guidance, never medical or dietary advice, and the app says so.
  The sources are in `fuelling.ts`: Thomas, Erdman and Burke (2016), Jeukendrup (2014) and Sawka and others (2007).

Weather, the course's profile and the Athlete's own fuelling history are left out.

## Fuelling a Workout

A long run or ride is where the gut learns to take carbohydrate, so race day never asks for something the Athlete has not practised.
`workoutFuelling` reads the same table as the Fuelling Checklist, for a run or ride over an hour.
The range does not build up week by week, since the long sessions themselves are the practice.

## Recovering from a race

The days after an A or B Goal Event should recover from the race the Athlete ran, not the one planned, since a marathon run in five hours costs more than one run in three.
`recoverFromRace` sizes the easy days, and after a run the days without running, to how long it took.

- **It only touches the race's Sport.**
  Strength and the other Sport stay, since easy riding is the usual recovery from a marathon.
- **A later Goal Event and its Taper stay**, so two close Goal Events keep what the plan traded between them.
- **It makes no change when the plan already recovers enough.**

## Forecasting a Goal Event

An Athlete wants to know what they could do at a Goal Event today, and on the day if training goes as planned.
`forecastGoalEvent` answers with a range and how sure it is, never one number, since a Forecast must never read as a promise.

- **A run** scales the Athlete's recent hard efforts to the distance with Riegel's formula, a climb costing ten times its metres on the flat.
- **A ride** takes the threshold power they can hold for that long over the course, with Martin and others' model of cycling power.
- **One or two exceptional days never set it**: the third fastest day does.
- **A course type stands for a band of climbing**, and the Forecast widens by the whole band, so it is never as sure as the exact climbing, which outweighs it.
  TrainWise plans no routes, so the Athlete types either in.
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
  HRV has no such note, since RMSSD and SDNN are never compared and two sources of one kind have no default yet.
  A Provider can itself merge two devices, which Readiness cannot tell apart.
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
- **The numbers are chosen to stay quiet rather than alarm.**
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

## Owner choices

The owner approved these decisions, which the sections above describe:

- 1 hard session in Base, 2 in Build, Peak and Taper, 1 opener in a Goal Event's Week, and at most 1 below 4 hours a Week.
- The load limit of 10% over the busiest of the last four Weeks, growth of 7% a Week, three loading Weeks to one recovery Week at 65%, and two easy hours always allowed.
- The Restrictions and the return to training, with no strength under any Restriction and the 45-minute limit under `no-running` and `easy-cycling-only`.
- Anchoring on Goal Events, and showing the trade-off between A Goal Events rather than refusing.
- No running in the days after a running race.
- Hard sessions at most 40% of a Week's target, with the approved number of them kept first by shortening them.
- A long session as a key day for spacing hard days.
- Strength the day before a long session when no other day is free, rather than none, but never the day before a hard session or a Goal Event, also across the end of a Week, and never at the cost of a long or hard session or more than 5% of the Week's Training Load.
- Strength on a day the hard-share cap freed under the same rule, never as a Week's only Workout where riding or running could have that time, and alone only when the Week's target is below one easy session.
- No Goal Event planned inside an Interruption.
- A Restriction's own Sports planned for an Athlete without history in them, only when it rules out all of theirs, and one session a day under every Restriction.
- No long session before a B race in its Week.
- Busy time off resuming normally, with 3 easy days only when the Athlete asks to ease back in.
- A change that only takes load away never refused for a later Week's load limit; the later Weeks are trimmed so the load builds back gradually instead.
- A moved Threshold: at least 3 days within the last 42, since it was last set, each at least 3% past it, the third strongest day's value, highly sure from 5 days, 95% of a ride's best 20 minutes, 10 minutes at the threshold heart rate for a run's pace, and threshold power only ever moving up.

Every other coaching number is a documented default, chosen within what the sources give or, where they give nothing, conservatively.
They stand until the owner revisits them, and any change goes through the [golden scenarios](#golden-scenarios) and a new engine version.

| Default                                      | Value                                                                                                                                                                                                                                                                                                                                            | Basis                                                                                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Taper length                                 | 3 Weeks for a marathon, 2 for a half marathon or an A ride of 150 km or more, 1 otherwise                                                                                                                                                                                                                                                        | Bosquet and others (2007); Pfitzinger and Douglas for the marathon                                                                                                 |
| Taper shares of the training level           | 80, 65 and 45% over 3 Weeks; 70 and 50% over 2; 55% over 1                                                                                                                                                                                                                                                                                       | Bosquet and others (2007), a 41 to 60% cut in volume; Mujika and Padilla (2003)                                                                                    |
| Peak and Build                               | Up to 2 Weeks of Peak, 2 once 6 Weeks are left before the Taper and 1 once 3 are, and up to 8 Weeks of Build, Base taking the rest                                                                                                                                                                                                               | Bompa and Haff, a specific phase after a general one                                                                                                               |
| Recovery after an Anchor                     | 2 Weeks after a marathon, 1 after any other A or B, none after a C; 50% of the training level, then 90% of it to build from                                                                                                                                                                                                                      | Pfitzinger and Douglas on recovering from a marathon; the rest is our choice                                                                                       |
| B and C Goal Events inside the season        | A B Week at 80% with the 2 days before and the day after easy; a C trained through with the day before and after easy; either counted as a hard session                                                                                                                                                                                          | The A, B and C race priorities of Friel's _Training Bible_; the numbers are our choice                                                                             |
| Two close Goal Events                        | The higher Priority, or the first of two in one Sport, keeps its whole Recovery and the second's Taper takes what is left, raced at the end of the Recovery with none left; equal Priority in different Sports keeps one Week of Recovery and gives the rest to the second's Taper; a Taper given way costs its Forecast 2% times the share lost | Pfitzinger and Douglas on recovering from a marathon; Mujika and Padilla (2003) on what a taper adds; the rest is our choice                                       |
| Days around a Goal Event                     | The day before easy and at most 40 minutes; the 2 days before an A or B easy; 3 easy days after an A and 1 after a B or C                                                                                                                                                                                                                        | Pfitzinger and Douglas's race weeks; our choice                                                                                                                    |
| Training level after time off                | 90% after up to 3 days, 80% up to 7, 70% up to 14, 60% up to 28, 50% beyond                                                                                                                                                                                                                                                                      | Our conservative choice; no single source sets it                                                                                                                  |
| Time off as rest                             | A recovery Week becomes a loading Week while the restart after 4 or more days off still runs                                                                                                                                                                                                                                                     | Our choice: the time off already gave the rest                                                                                                                     |
| Strength after an illness, injury or surgery | None for the 7 days of the restart                                                                                                                                                                                                                                                                                                               | Our conservative choice                                                                                                                                            |
| No Goal Event                                | 12 Weeks of Base                                                                                                                                                                                                                                                                                                                                 | Bompa and Haff's general preparation; our choice of length                                                                                                         |
| Sport split                                  | 60 to 40 when the other Sport has a Goal Event, 75 to 25 when it does not                                                                                                                                                                                                                                                                        | Section 4.2 of the [product brief](../../../PRODUCT.md)                                                                                                            |
| Long session shares                          | A long run 30% of the Week's running, 40% below 5 hours; a long ride 40% of the Week's riding; the other Sport's long session once it has 150 minutes                                                                                                                                                                                            | Daniels, 25 to 30% at higher mileage; beginner half-marathon plans for the 40%                                                                                     |
| Long session caps                            | A long run 90 minutes towards a 10 km, 120 a half marathon, 180 a marathon, 75 otherwise; a long ride 210, or 330 towards 150 km or more, and 150 otherwise                                                                                                                                                                                      | Pfitzinger and Douglas; Coggan and Allen                                                                                                                           |
| Work in a hard run                           | Threshold work at most 10% of the Week's running, VO2max work 8%, race-pace work 20%                                                                                                                                                                                                                                                             | Daniels for threshold and interval pace; race pace is our choice                                                                                                   |
| A Goal Event's own Training Load             | Left out of its Week's Training Load                                                                                                                                                                                                                                                                                                             | Our simplification until the engine estimates it                                                                                                                   |
| Strength weight                              | Two reps in reserve: a cue without history, and with it the weight that leaves them, by Epley's estimate from sets of 1 to 10 reps, at most the heaviest lifted, rounded down to 2.5 kg                                                                                                                                                          | Helms and others (2016) for reps in reserve; Epley (1985) for the estimate                                                                                         |
| Strength rest                                | 180 s after a squat or Romanian deadlift set, 90 s after a split squat set, 60 s after a calf raise or plank set                                                                                                                                                                                                                                 | The two to three minutes common for heavy compound lifts; our choice for the rest                                                                                  |
| A Workout shortened or eased by hand         | An easy or long session to two thirds, at least 30 minutes; a hard one to its Template's shortest; each only when it takes at least 5 minutes off; an easy one in place of a hard one; strength to 30 minutes                                                                                                                                    | Our choice                                                                                                                                                         |
| A Missed Workout                             | Easy sessions, strength and Goal Events skipped; a hard or long session in place of a later easy session of its Sport in its Week, as planned or shortened, the other later easy sessions trimmed to make room, or else skipped                                                                                                                  | Our choice, within the brief's rule never to cram a missed session into the Week                                                                                   |
| Race Week                                    | A and B Goal Events on their day in the approved plan, from 7 days before to the day itself; none under an Interruption but pain, and under pain a race to confirm with no stretch pacing                                                                                                                                                        | Our choice; Pfitzinger and Douglas's race weeks; section 7 of the brief for pain                                                                                   |
| Run pacing                                   | Even, at each Target's pace, splits every 5 km; to finish, the middle of the endurance band, 78 to 87% of threshold speed                                                                                                                                                                                                                        | Abbiss and Laursen (2008) on even pacing; Daniels for long runs at easy pace                                                                                       |
| Ride pacing                                  | At most 95% of threshold power up to 1 hour, 90% up to 2, 85% up to 4, 80% up to 6 and 75% beyond, by each Target's time; the first hour 10 points lower and the second 5; heart rate in step through the bands                                                                                                                                  | Coggan and Allen's intensity factors for races, about 0.95 to 1.05 up to an hour and 0.85 to 0.95 for two to four hours; beyond four hours our choice              |
| Estimated speeds                             | 25 km/h for a ride and 2.5 m/s for a run, only where no time Target or threshold pace says                                                                                                                                                                                                                                                       | Our choice                                                                                                                                                         |
| Carbohydrate                                 | Carbohydrate-rich meals for 2 days before past 90 minutes; breakfast 3 hours before; 30 to 60 g an hour during past 60 minutes, and 60 to 90 past 150 up to what has been practised, every 20 minutes                                                                                                                                            | Thomas, Erdman and Burke (2016); Jeukendrup (2014)                                                                                                                 |
| Readiness's Usual Range                      | The middle 80% of the 42 days before today, at least 30 minutes, 4 bpm, 5 ms or 5 of Form wide, shown from 14 days of values; a value up to 7 days old shown as from an earlier day, never judged                                                                                                                                                | The owner's recommended default in #170; 42 days, as Fitness counts                                                                                                |
| Readiness's sources                          | The source with the newest value, on the same day the one that can judge, then Intervals.icu, each against its own Usual Range; a disagreement is more than 60 minutes of sleep or 5 beats a minute apart                                                                                                                                        | The owner's recommended default in #178, as section 11 of the product brief trusts Intervals.icu                                                                   |
| Readiness's judgement                        | Off outside the Usual Range on the worse side, far off past half its width; go easier with two off, or a resting heart rate, HRV or Form far off, never one short night alone, easy only with three off, two far off, or a resting heart rate or HRV off 3 days in a row                                                                         | Our conservative choice, and the owner's that a short night alone is not enough; Plews and others (2013) on reading HRV against the Athlete's own rolling baseline |
| Fluid and electrolytes                       | Drinking with breakfast; 400 to 800 ml an hour during past 60 minutes, to thirst; electrolytes past 120 minutes                                                                                                                                                                                                                                  | Sawka and others (2007)                                                                                                                                            |

## Golden scenarios

The Synthetic Athletes' seasons, from [`domain/simulation`](../simulation/README.md), run through the engine on every change, in `golden/golden.spec.ts`.
Each one's engine inputs were made from its roster entry, its body as Thresholds and Zones, a simulated month as its recent Training Load, and the Goal Events, Availability and Interruptions it describes, then frozen as data in `golden/inputs/`.
Frozen, so a change to the simulator never changes a golden plan; only a change to the engine does.
`golden/scenarios.ts` names each scenario and says what it tests.
`two-a-events` adds the two-event Athlete aiming at a marathon and a 200 km ride eleven days apart, both A, to keep that trade-off in view.
Three more weigh [two close Goal Events](#two-close-goal-events) for the same Athlete: `a-events-a-week-apart`, the marathon and the ride a week apart, both A; `a-then-b`, the ride as a B two weeks after the marathon; and `b-before-a`, a B half marathon two weeks before the marathon.
`golden/close-goal-events.ts` renders into `golden/plans/close-goal-events.txt` each of those four plans from four weeks before the marathon, with the two-event Athlete's frozen season from `golden/inputs/forecasts.json`, then each Goal Event with the other Priority as a Scenario plans it: the trade-offs and both Goal Events' Forecasts each time, so a reviewer sees one Goal Event's Priority move the other's Forecast; a ride of 200 km gets no range, as [Forecasting a Goal Event](#forecasting-a-goal-event) says, so the running pairs show it.
The fingerprint covers it like a plan.
`chosen-sports` gives the two-event Athlete running and strength as their Chosen Sports with no gym, so the sportive brings cycling back and strength is bodyweight.
`golden/one-day-free.ts` renders into `golden/plans/one-day-free.txt` the novice starting on a Thursday with only Saturday and an hour a week, as [Filling a Week](#filling-a-week) describes; the fingerprint covers it like a plan.
`mobility` gives the time-crunched Athlete every Sport and mobility as their Chosen Sports, so a reviewer sees where mobility finds room in their few hours, and that the sore foot's Restriction takes it out.
`running-with-gym` gives the novice running alone as their Chosen Sports with a gym, so it plans as the novice did: gym access says what strength could use, and changes nothing when strength is not chosen.
`golden/redraft.ts` renders into `golden/plans/redrafts.txt` the novice's season drafted again on the Wednesday of each Week of its Base and Build: the kind of each Week lived, then of each Week of the Draft, so a reviewer sees each Draft carry on the recovery Week rhythm, as [The season](#the-season) describes; before engine 1.28.0, the Draft from 2027-01-27 planned six loading Weeks in a row.
The fingerprint covers it like a plan.

`golden/options.spec.ts` renders the Workout Options each Synthetic Athlete gets into `golden/options/<scenario>.txt`, for the plan's second Week and the Week after each Interruption, seen from the Sunday before: each option, its Week's load, and whether it is offered or left out and why.
A changed option fails it until `-u` rewrites the file and a reviewer reads the diff; it is not part of the engine's fingerprint, since no Version holds options, so it needs no new engine version.
The Coach reads options through its `workout_options` tool, so a change to what they hold still asks for a new run of [the Coach's eval](../contexts/coaching/README.md#scoring-the-coach), whose own fingerprint hashes what the Coach's tools answer.

`golden/forecasts.ts` renders each Synthetic Athlete's Forecasts into `golden/plans/forecasts.txt`, from 60 weeks of their season up to their first Goal Event, so Fitness has its 252 days before the first day forecast.
`golden/freeze-forecasts.ts` made `golden/inputs/forecasts.json` from the simulation, with the Goal Events of their roster entry, their Thresholds as set 24 weeks before the first Goal Event, their weight, and how much of their plan each followed; run it again only to change the frozen data on purpose.
It forecasts every Goal Event ahead on every fourth Monday of those 24 weeks and three days before the first, against the Season Plan the engine makes on that day, and a 100 km run and a 300 km ride for the two-event Athlete, which get no range.
`rising` gets faster over its season, so its likely 10 km and half marathon times come down; a Goal Event far off gets a wider range and lower confidence than one close by; time-crunched, which follows its plan loosely, gets wider ranges.
Time-crunched's 100 km sportive has its course, 1,200 m of climbing, so it gets a range with no 20% slow end and is `medium` where the evidence allows, while the two-event Athlete's 180 km sportive has none and stays `low`, with adding the course as an improvement.
The last part races time-crunched in a hilly 60 km ride two weeks before their last checkpoint, 4% faster than their training said, and forecasts their sportive that day again: about 4% faster than without the race, with a narrower range and the race among what it rests on.
The fingerprint covers it like a plan.

`golden/thresholds.ts` renders the likely Thresholds of two Synthetic Athletes into `golden/plans/thresholds.txt`, from the last six weeks of their seasons frozen in `golden/inputs/thresholds.json`.
`rising` gets 8% faster and stronger over its season while its Thresholds stay as set, so both its Thresholds move; `one-good-day` is the steady two-event Athlete with one ride far above the rest, which moves nothing.
`novice-drifting` and `two-event-drifting` are their runs of the six weeks before their seasons, from the simulation with heart rate drifting, at threshold heart rates of 176 and 174: steady tempo and long runs drift into the window at a pace below threshold, which before engine 1.25.0 proposed a running Threshold 20% and 6% slower, and now moves nothing.
The fingerprint covers it like a plan, since a stored answer names the engine version it was worked out under.

`golden/readiness.ts` renders each Synthetic Athlete's Readiness on every morning of the 24 Weeks before the golden scenarios' first day into `golden/plans/readiness.txt`, from their own simulated Wellness and Training Load, which `golden/freeze-readiness.ts` froze into `golden/inputs/readiness.json`; run it again only to change the frozen data on purpose.
Both freeze scripts end a season as the day it leads up to begins where the athlete lives, and date each session by the athlete's own day, as the simulation does; the frozen files were made before that, by UTC days, and stay as they are until refrozen on purpose.
`two-sources` is `two-event` wearing a second watch that reaches Apple Health, reading a steady 50 minutes less sleep and 4 beats more, with HRV as SDNN, while Intervals.icu misses every seventh day and ten days in the middle: each part names its Provider in brackets and any `disagrees`, so a change to which source is read, or when two disagree, fails until approved.
`two-event` goes easier and then easy only, with `rest-if-unwell`, in the days around its two weeks off ill; `novice` is judged without HRV, which its device never records; and every Synthetic Athlete is ready on most mornings, going easier on a few, such as a resting heart rate and HRV both off the morning after a hard day.
The fingerprint covers it like a plan, since a stored Readiness names the engine version it was worked out under.

`golden/check-ins.ts` renders into `golden/plans/check-ins.txt` the mornings of the same 24 Weeks each Synthetic Athlete would be asked a Check-in, with the sessions they did that day as its Workouts, the doubts and the questions, and how many mornings it asked of those with a hard or long Workout, so a change in how often it asks is seen in review.
`freeze-readiness.ts` froze the kind of each session beside the Wellness, from its name, so an easy run the roster runs a little hard is still easy.
It asks on few mornings: 21 of 161 for `two-event`, about one a week, 18 for `time-crunched`, 10 for `rising` and 3 for `novice`, which has few hard or long days.
The fingerprint covers it too.
`golden/easier-days.spec.ts` renders into `golden/easier-days/<scenario>.txt` the Proposals each Synthetic Athlete's season would get from Readiness: each of their frozen mornings of going easier or easy only, laid whole weeks later onto their golden plan weekday for weekday, from the Monday of their first morning to the Monday the plan starts, with the easier day offered against the plan as it is, or why none, or `outside the plan` for a morning that lands past its end.
Each Proposal is run through the checks drafting runs, and one they would refuse says so.
`two-event` gets its long runs and a long ride shortened, one of them with two later long sessions trimmed to build back, and a hard run eased, `time-crunched` a hard ride eased, `novice` a long run shortened, and most low mornings fall on an easy day and get nothing; none needs the swap.
Like the options file, it fails until `-u` rewrites it and a reviewer reads the diff, and it is not part of the engine's fingerprint.

Each plan is rendered as text into `golden/plans/<scenario>.txt`, one Workout to a line, and compared with the committed file.
A change that alters any decision fails the spec until it is approved:

1. Run `pnpm --filter backend tests domain/engine -u`, which rewrites the plan files.
2. Read their diff: it shows each changed Workout, Week and reason, line by line.
3. Bump `ENGINE_VERSION` in `version.ts` and add the new version's fingerprint, which the failing fingerprint test prints, to `golden/fingerprints.json`.
4. Commit the plans, the version and the fingerprint together, so the reviewer approves the change in the diff.

The fingerprint test fails while the plans change and the version does not.
Writing a new fingerprint under the old version would get past that test, so CI also checks, in `.github/scripts/engine-fingerprints.sh`, that every version `master` already holds keeps its fingerprint: a change may only add a version.
Together they mean a changed decision can never ship under an old version.
CI never writes a plan file, so a missing or changed one fails there too.

## Tests

All of them are unit tests, with no database.

- `season.spec.ts`, `load.spec.ts`, `week.spec.ts`, `sports.spec.ts`, `interruptions.spec.ts`, `targets.spec.ts`, `exercises.spec.ts` and `render.spec.ts` test each rule through `planSeason`.
- `properties.spec.ts` uses fast-check on random inputs, with start dates across a dozen years, leap days and the weeks the clocks change among them:
  - nothing inside an Interruption that stops training, no Goal Event inside any Interruption, and only easy, allowed Workouts under a Restriction;
  - no Week over the load limit, and no limit below two easy hours;
  - hard days apart from each other, from Goal Events and from the day after a long session, and the opener before its Goal Event;
  - no running in the days after a running Goal Event;
  - no long session before a B race in its Week;
  - restart days that stay easy;
  - mobility only on a day holding nothing else or only easy sessions, at most two a Week, with every other Workout and the Week's Training Load as without mobility, no rule broken that the plan without it keeps, and a Week without mobility saying why unless it holds no training;
  - Workouts only on the Athlete's days, slots and hours;
  - reasons that hold for the Week as planned: a `long-too-short` whose minutes are the Week's easy time of that Sport and under its least, `long-session` only at its least, each `hard-session` counting the hard sessions its Week holds, each strength reason true of its day and the day after, and every Week that would hold strength but has none, unless it is fully off, carrying exactly one reason, and a true one: `strength-no-room` only where every day of the Athlete's holds a long session or Goal Event, a hard session it cannot share, or comes the day before a hard session or Goal Event, `strength-turned-back` only beside a free day before a long session or a day the cap freed, `strength-made-way` never in a race Week, time off, pain or a race only where they fall, and named ahead of a turned-back day wherever time off took a free day, a trim's `limit` of `load` only in a Week trimmed to its load limit, and of `hours` only in one that was over its minutes then and fits them now, for an Athlete with a gym, one who chose bodyweight strength, and one with pain;
  - no Week holding strength alone, or nothing at all, where the same Week without a gym holds riding or running, and every `strength-made-way` Week holding the same Workouts as without a gym, with no race among them;
  - no strength the day before a hard session or a Goal Event, across the end of a Week too;
  - no more than three loading Weeks in a row when the plan is drafted again on any day of it, counting the Weeks lived before;
  - and the same plan for the same inputs with every list shuffled.

  CI runs them with a fixed seed.
  Each has 5 seconds of CPU time, as `process.threadCpuUsage` counts it, rather than a wall-clock timeout, so a slower engine fails them and a busy machine does not.
  For a wider search now and then, run them with `ENGINE_SEED=random`, or a seed a failure printed, such as `ENGINE_SEED=random pnpm --filter backend tests domain/engine/properties.spec.ts`.

- `purity.spec.ts` checks that the engine's own files import only each other and read no clock, randomness, network or environment.
- `check.spec.ts` tests checking a change, through `checkChange`.
- `options.spec.ts` tests the Workout Options, through `optionsFor`, and `build-back.spec.ts` building back gradually.
- `pain.spec.ts` tests Pain Reports through `planSeason`, `painEasings` and `easePain`.
- `missed.spec.ts` tests Missed Workouts through `resolveMissed`.
- `thresholds.spec.ts` tests spotting a moved Threshold, through `likelyThresholds`.
- `threshold-test.spec.ts` tests offering a Threshold Test, through `thresholdTests`.
- `race-week.spec.ts` tests Race Week, through `raceWeeks`, and `golden/race-week.spec.ts` renders each Synthetic Athlete's.
- `forecast.spec.ts` tests forecasting a Goal Event, through `forecastGoalEvent`.
- `readiness.spec.ts` tests Readiness, through `judgeReadiness` and `formBetween`, and asking a Check-in, through `checkInFor`.
- `insights.spec.ts` tests each Insight's rule at its limits, through `noticeInsights`.
- `golden/golden.spec.ts` holds the golden scenarios and the version fingerprint; `golden/pain.ts` adds each place and severity of pain, and pain reported again, eased on the two-event Athlete's season, into `golden/plans/pain.txt`, `golden/thresholds.ts` each likely Threshold into `golden/plans/thresholds.txt`, and `golden/missed.ts` the time-crunched Athlete's Missed Workouts into `golden/plans/missed.txt`, all of which the fingerprint covers too.

## What it leaves out

- Adapting to what happened beyond a Missed Workout and pain, which is Stage 3; it checks a change, as [Checking a change](#checking-a-change) describes, eases pain, as [Pain](#pain) does, and answers Missed Workouts, as [Missed Workouts](#missed-workouts) does.
- Storing a Season Plan, which [`planning`](../contexts/planning/README.md#season-plans) does, sending Workouts to the watch (#27), and any screen.
- Mobility sessions, which no Template covers yet, and recovery days from Availability, which the athletes context does not hold yet.
- Estimating a Goal Event's own Training Load: the Goal Event is a Workout without a template, and a Week's Training Load leaves it out.
- Choosing Exercises for the Athlete beyond gym or no gym and their Strength Focus: every strength Workout of a template has the same Exercises, the weight grows only as the history does, and a bodyweight Exercise grows only from one Phase to the next.

## Layout

| File                | What it holds                                                           |
| ------------------- | ----------------------------------------------------------------------- |
| `index.ts`          | What callers use: `planSeason`, `renderPlan`, the types and the version |
| `inputs.ts`         | The engine's own input types                                            |
| `plan.ts`           | The Season Plan's types and the reason codes                            |
| `rules.ts`          | Every number the engine decides with                                    |
| `season.ts`         | Phases and Weeks, worked back from the Anchors                          |
| `calendar.ts`       | What each day allows, from Availability, Interruptions and Goal Events  |
| `week.ts`           | Filling one Week                                                        |
| `plan-season.ts`    | The season Week by Week, with the training level and the load limit     |
| `templates.ts`      | The Workout Templates                                                   |
| `exercises.ts`      | The Exercises the strength templates use, and their weights             |
| `intensity.ts`      | Intensity bands and Training Load                                       |
| `targets.ts`        | Targets in the Athlete's own numbers and Zones                          |
| `render.ts`         | The plan as text                                                        |
| `check.ts`          | Checking a change to a plan against the rules it must keep              |
| `options.ts`        | The Workout Options: moving, swapping, shortening and easing a Workout  |
| `build-back.ts`     | Trimming later Weeks after a change that takes load away                |
| `pain.ts`           | Pain Reports into Restrictions, the Proposal easing them, their numbers |
| `missed.ts`         | The Resolution of Missed Workouts                                       |
| `scenario.ts`       | A what-if planned on a copy of the inputs                               |
| `thresholds.ts`     | Spotting a Threshold that moved, and its numbers                        |
| `threshold-test.ts` | Offering a Threshold Test for a stale Threshold, and its numbers        |
| `race-week.ts`      | Race Week: pacing and the rest of the Taper, and its numbers            |
| `fuelling.ts`       | Fuelling for a Goal Event and a long Workout, and its numbers           |
| `forecast.ts`       | Forecasting a Goal Event as a range, and its numbers                    |
| `condition.ts`      | Fitness, Fatigue and Form, as the app works them out                    |
| `readiness.ts`      | Judging today's Readiness against the Usual Range, and its numbers      |
| `check-in.ts`       | Whether to ask a Check-in today, and which questions                    |
| `insights.ts`       | What TrainWise notices the Athlete should know, and its numbers         |
| `golden/`           | The golden scenarios, their frozen inputs, their plans and fingerprints |

## Sources

- Abbiss and Laursen (2008), "Describing and understanding pacing strategies during athletic competition", _Sports Medicine_.
- Bompa and Haff, _Periodization: Theory and Methodology of Training_.
- Bosquet, Montpetit, Arvisais and Mujika (2007), "Effects of tapering on performance: a meta-analysis", _Medicine and Science in Sports and Exercise_.
- Coggan and Allen, _Training and Racing with a Power Meter_.
- Daniels, _Daniels' Running Formula_.
- Epley (1985), _Boyd Epley Workout_, the source of the one-repetition maximum estimate.
- Friel, _The Cyclist's Training Bible_.
- Gabbett (2016), "The training-injury prevention paradox: should athletes be training smarter and harder?", _British Journal of Sports Medicine_.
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
- Seiler and Kjerland (2006), "Quantifying training intensity distribution in elite endurance athletes: is there evidence for an 'optimal' distribution?", _Scandinavian Journal of Medicine and Science in Sports_.
- Spurrs, Murphy and Watsford (2003), "The effect of plyometric training on distance running performance", _European Journal of Applied Physiology_.
- Stöggl and Sperlich (2014), "Polarized training has greater impact on key endurance variables than threshold, high intensity, or high volume training", _Frontiers in Physiology_.
- Thomas, Erdman and Burke (2016), "American College of Sports Medicine joint position statement: nutrition and athletic performance", _Medicine and Science in Sports and Exercise_.

The sources set the shape: the split of easy and hard, the taper, the load limit, the place of strength, even pacing and how much to eat and drink.
The exact numbers in `rules.ts` are our choices within the ranges they give, and the golden scenarios test the software, not physiology, as section 15 of the brief says.
