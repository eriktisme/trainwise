# Training Engine

An Athlete gets a Season Plan built for their Goal Events and the time they really have: Phases from Base to Taper, each Week filled with Workouts that fit their days and hours, and nothing planned while they are ill, injured or away.
The Training Engine is the rules-based part of TrainWise that makes that plan, as the [product brief](../../../PRODUCT.md) asks in section 5.1, so the Coach can explain a plan but never invent one.

It is a pure TypeScript library.
It reads no database, network, clock or randomness, so the same inputs and the same engine version always give the same plan.
It imports nothing from a context: it defines its own input types, and a context that calls it maps its records onto them.
Every decision carries a reason, a code and its numbers, so Stage 2 can show the Athlete why.

It plans, and drafts the changes that answer pain and Missed Workouts; it does not send Workouts anywhere, as [What it leaves out](#what-it-leaves-out) lists, and the planning context stores each plan it makes as a Version.

## Using it

```ts
import { planSeason, renderPlan } from '@/domain/engine'

const plan = planSeason({
  startsOn: '2027-01-04', // usually today, in the Athlete's time zone
  goalEvents, // from the planning context
  availability, // from the athletes context
  interruptions, // from the athletes context
  thresholds, // Thresholds and Zones, as the Athlete Profile holds them
  recentActivities, // at least the four weeks before startsOn, from training
  strengthHistory, // what the Athlete lifted, once a Provider brings it
  sports, // the Chosen Sports, from the athletes context, once the Athlete chose
  loadingWeeksBefore, // from loadingWeeksUpTo, for a Draft made while a plan is in force
})
renderPlan(plan) // the plan as text, one Workout to a line
```

The inputs mirror the contexts' shapes on purpose, so the mapping is a copy, but the engine does not depend on them:

- **Goal Events**: date, Sport (running or cycling), distance, Priority A, B or C, and the minimum and stretch Targets.
- **Availability**: hours a week, preferred days with times of day, double days and gym access.
- **Interruptions**: type, first day, last day or until cleared, a Restriction from the closed list, and for busy time off whether the Athlete wants to ease back in.
- **Thresholds and Zones**: threshold pace, power and heart rate per Sport, and the Zones as ceilings, often seven of each, as Intervals.icu keeps them.
- **Recent Activities**: the day and the Training Load of each, for where the Athlete's training stands.
- **Strength history**: the sets the Athlete lifted, each an exercise's key, kilograms and reps, to set the weight of each Exercise; absent or empty, as it is until Hevy (#84) brings it, every weight is a reps-in-reserve cue, as [Strength Exercises](#strength-exercises) describes.
- **Chosen Sports**: the Sports the Athlete chose to train, as [Which Sports](#which-sports) describes; absent for an Athlete who never chose.
- **Strength Focus**: what the Athlete's strength sessions train, `lower body` or `full body`, as [Full-body strength](#full-body-strength) describes; absent is lower body.
- **Loading Weeks before**: how many loading Weeks in a row the Season Plan in force held right before the first Week, so a Draft made mid-season carries on its recovery Week rhythm, as [The season](#the-season) describes; absent is none.

The Season Plan that comes back holds Phases, each made of Weeks, each holding Workouts with their steps and targets, or for strength and mobility their Exercises, plus the trade-offs the season makes.

## Which Sports

The Athlete says which Sports they want to train, their Chosen Sports, as [`GLOSSARY.md`](../../../GLOSSARY.md) defines them, so a plan never trains a Sport they did not ask for.

- **Running and cycling** are planned when chosen, whether or not the Athlete trained them before; a Sport with no history starts from its share of the same Training Load, so adding one splits the load rather than adding to it.
- **A Goal Event ahead in a Sport left out** brings that Sport back for the plan, since the plan trains towards every Goal Event, and the plan names it as `goal-event-sport-added`, with the Goal Event and the Sport.
- **Strength** is planned when chosen, with or without a gym.
  Gym access only says what equipment it can use: with a gym, the weighted Templates; without one, the bodyweight ones, as [Workout Templates](#workout-templates) lists them.
  Before 1.9.0 strength chosen without a gym planned none, and the plan said so as `strength-needs-gym`; Versions stored then keep that trade-off.
- **Mobility** is planned only when chosen, from engine 1.29.0, as [Mobility](#mobility) describes; an Athlete who never chose gets none.
- **An Athlete who never chose**, whose input has no `sports`, is planned as before 1.4.0: every endurance Sport with a Goal Event ahead or an Activity before the plan, and strength whenever they can get to a gym.
  So every stored Version's input still gives the same plan.

## The season

The season is worked back from its Anchors: each Anchor is the Goal Event a stretch of the Season Plan is built towards, as [`GLOSSARY.md`](../../../GLOSSARY.md) defines it.
Every A Goal Event is an Anchor.
A B or C Goal Event after the last A becomes one too, so a season that ends on a B sportive still builds towards it.
Where two Anchors fall in one Week, the Week builds towards the one first by Priority, then date, then Sport.
Without any Goal Event the engine plans 12 Weeks of Base in the Sport the Athlete trained most.
A Goal Event inside an Interruption is not planned at all, and the plan names it as `goal-event-during-interruption`, with the Goal Event and the Interruption, so the app can ask the Athlete to move or drop it.
Inside a Pain Report's Restriction alone it stays in the plan, as [Pain](#pain) says.

From each Anchor backwards come its Taper, then up to 2 Weeks of Peak, up to 8 of Build, and Base with whatever is left.
After it comes a Recovery phase.

| Goal Event                     | Taper Weeks, its own Week included | Recovery Weeks after |
| ------------------------------ | ---------------------------------- | -------------------- |
| A marathon, 42 km or more      | 3                                  | 2                    |
| A half marathon, 21 km or more | 2                                  | 1                    |
| A shorter A run                | 1                                  | 1                    |
| An A ride of 150 km or more    | 2                                  | 1                    |
| A shorter A ride               | 1                                  | 1                    |
| B, as an Anchor                | 1                                  | 1                    |
| C, as an Anchor                | 1                                  | none                 |

Taper Weeks aim for 80%, 65% and 45% of the training level for three Weeks, 70% and 50% for two, and 55% for one, keeping the hard sessions while cutting the easy volume.
That follows the meta-analysis by Bosquet and others (2007), where a taper of about two weeks that cut volume by 41 to 60% and kept intensity and frequency gave the best results, and Mujika and Padilla (2003).
Pfitzinger and Douglas's _Advanced Marathoning_ tapers a marathon over three weeks; the shorter tapers for shorter events are our choice within that research.

- **B Goal Events inside the season** get a lighter Week, at 80% of the training level, with the two days before them easy and the day after easy.
  The race is that Week's long effort, so no long session comes before it in its Week (`no-long-before-b-race`).
  A B inside an A's Taper gets no lighter Week of its own, since the A keeps its whole Taper and the Taper already eases, and the plan says so (`b-event-in-taper`), as [Two close Goal Events](#two-close-goal-events) describes.
- **C Goal Events** are trained through: the day before and the day after are easy.
- **Every Goal Event in a Week that it is not the Anchor of**, B or C, counts as one of that Week's hard sessions.
- **After a running Goal Event** there is no running for 7 days after a marathon, 4 after a half marathon and 2 after a shorter race, while cycling may go on.
  Easy cross-training in the first week after a marathon is common coaching practice; the exact days are our choice.
- **Two Goal Events too close together** are allowed, as the planning context promises, and weighed against each other, as [Two close Goal Events](#two-close-goal-events) describes, rather than refused.

### Two close Goal Events

An Athlete with two Goal Events close together, such as a marathon and a long ride under two weeks apart, gets a season that gives each what it needs most, and sees what the plan traded between them and why.
Two Anchors are close when the Recovery after the first and the Taper before the second do not both fit in the Weeks between them, the second's own Week included.
From engine 1.23.0 the engine weighs them by their Priority, the gap and their Sports, rather than always cutting the Recovery first:

- **One outranks the other** (`priority`): an A, then a B or C after the last A, as they come as Anchors.
  The A keeps its whole Recovery, and the lower Goal Event's Taper takes what is left.
  With nothing left, it is raced in the last Week of the A's Recovery, at the Recovery's load with no opener, its two days before easy, and its own Recovery after it.
- **Equal Priority, one Sport** (`same-sport`), such as two marathons: the same legs race again, so the first keeps its whole Recovery and the second's Taper takes what is left, as above.
- **Equal Priority, different Sports** (`other-sport`), such as a marathon and a 200 km ride: the first keeps the Week right after it to recover, which also holds its easy days and its days without running, and the second's Taper takes as much of the rest as it wants, the Recovery whatever is left.
  The second Sport can sharpen while the first recovers, since easy riding is the usual recovery from a marathon.
  A week apart, nothing is left after that first Week, so the second is raced in it.

So the first Goal Event, which the build works towards, always keeps its own Taper, and the second is raced on the fitness built for the first.
The build is shared by the split [Filling a Week](#filling-a-week) already gives a Sport with a Goal Event of its own, 60 to 40; growing the second Sport's long session towards its own Goal Event would change nothing, since on the hours of the golden Athletes its share, not its cap, sets how long it is.

Each trade names both Goal Events, so the app and the Coach can say what was given up and for which:

- `goal-events-weighed`, with the `first`, the `second`, the `daysApart` and what decided it, `by`.
- `recovery-cut-short`, with `for`, the Goal Event it fits, and `taper-cut-short`, with `for`, the Goal Event whose Recovery it keeps, 0 Weeks when raced inside it; without `for`, the plan simply starts too late for a whole Taper.
- `a-events-compete` for two A Goal Events, as before 1.23.0.
- `b-event-in-taper`, a B raced inside an A's Taper.

What it costs each Goal Event shows in its [Forecast](#forecasting-a-goal-event), as `gives-way`.
Coaching practice settles each rule, rather than any one source: Pfitzinger and Douglas give a marathon two weeks of recovery before hard racing, and racing again on unrecovered legs is the bigger risk, so a lower Priority or the same Sport never takes that Recovery; easy cross-training after a marathon is common, so a ride can taper while the legs recover from running.
`golden/plans/close-goal-events.txt` and the scenarios `two-a-events`, `a-events-a-week-apart`, `a-then-b` and `b-before-a` show each case, as [Golden scenarios](#golden-scenarios) describes.

Inside Base and Build, every 4th Week is a recovery Week at 65% of the training level: three loading Weeks, then one lighter one, the most common pattern in periodisation (Bompa and Haff, _Periodization_).
Time off counts as the rest a recovery Week would have given, so a recovery Week that falls while the restart after 4 or more days of an Interruption still runs, in the Week before it, becomes a loading Week (`rest-already-taken`).
A Draft made mid-season, such as the one approving a Proposal makes when it moves the inputs, carries on the rhythm of the Weeks the Athlete already lived rather than counting from its own first Monday.
Its input's `loadingWeeksBefore` says how many loading Weeks in a row the Season Plan in force held right before the Draft's first Week, which `loadingWeeksUpTo(input, plan, day)` counts from that plan, adding the count its own input carried when none of its Weeks before were lighter; a Week `rest-already-taken` made loading counts as the lighter one it stands in for, and Weeks no plan held count none.
The Draft's first loading Weeks count on from there, so it never plans more than three in a row together with the Weeks before it; absent, as in a first plan or an input stored before engine 1.28.0, is none.

## Filling a Week

Each Week gets a target Training Load from the training level, which is the Training Load of the last full loading Week, or the average of the four weeks before the plan to start with.
A loading Week aims 7% above it, a Peak Week holds it, and recovery, taper and B Goal Event Weeks take their share of it.
Then the Week is filled, in this order:

1. **Long sessions** on the weekend where the Athlete has it: the long run on Sunday and the long ride on Saturday, or the nearest preferred day.
   The Sport of the Anchor gets one wherever a day allows it, but not in its Goal Event's Week or in Recovery; the other Sport gets one once it has 150 minutes in the Week.
   A long run takes 30% of the Week's running, or 40% below 5 hours of running, since a runner on little time needs a larger share to reach the distance (Daniels' _Running Formula_ keeps it near 25 to 30% for higher mileage; beginner half-marathon plans let it reach 40% and more).
   It grows to at most 90 minutes for a 10 km, 120 for a half marathon and 180 for a marathon, and a long ride to 210, or 330 for a ride of 150 km or more; in the other Sport, to 75 minutes running or 150 riding.
   A long session that would come out shorter than 50 minutes running or 90 riding, rounded to 5 minutes as it is shown, is left out, the Week says so (`long-too-short`), and it is filled again without a day held for it, so a day that holds no long session keeps no hard session or strength away from the day before it.
2. **Hard sessions**, counted across running and cycling together: 1 in Base, 2 in Build, Peak and the Taper Weeks before the Goal Event's own, 1 opener in that Week, 1 in a recovery Week or a B Goal Event's Week, and none in Recovery.
   Below 4 hours a Week it is never more than 1.
   With both Sports, the first goes to the Anchor's Sport and the second to the other.
   Each goes only on a day that allows its Sport, so a hard run never lands in the days without running after a race.
   The opener comes before the Goal Event in its Week, never after it (`opener`); where no day before it allows one, the Week has none.
   This keeps the hard work to one or two sessions in five to eight, near the 80 to 20 split of easy to hard that Seiler and Kjerland (2006) found in well-trained endurance athletes, which Stöggl and Sperlich (2014) and the review by Kenneally and others (2018) support.
   Base is pyramidal, with tempo and sweet spot work, and Build and Peak polarised, with threshold and VO2max intervals.
3. **Keeping hard days apart.** Hard days have at least one day between them, across both Sports, across the end of a Week, and around a Goal Event, which counts as a hard day.
   A long session counts too: no hard session the day after one, in either Sport, across the end of a Week as well.
   A long ride on Saturday and a long run on Sunday may still follow each other.
   Where the days do not allow that, the Week gets fewer hard sessions and says so (`hard-sessions-reduced`).
   Hard days also keep away from the day before a long session where the days allow.
   From engine 1.21.0 no hard session comes on a Monday after a Sunday strength session either, since Weeks are filled one at a time and strength the day before would blunt it.
   So when the next Monday may be hard, a Week puts strength on its Sunday only when no other easy day away from its key days can take it, as hard sessions come first inside a Week too.
   Sunday still comes before the day before a long session, which strength takes only as a last resort, so a Week whose only other free day is the one before its long session puts strength on Sunday.
   Where Sunday was the only day because a hard session the hard-share cap later takes out held another, the Week also tries placing strength after the cap, and keeps that when strength lands elsewhere at no cost, by the rule above.
   A known gap: a strength session or a key session the Athlete did the day before the plan starts is not looked at, so the plan's first Monday may follow it.
4. **Most of the Week stays easy.** Hard sessions hold at most 40% of the Week's target Training Load.
   The approved number of hard sessions comes first: the last ones are shortened, a repeat or a minute of work at a time, until they fit (`hard-shortened`).
   Only when even a template's shortest form does not fit does a session go, the last first (`hard-share-capped`).
5. **Strength**, when [planned](#which-sports): once a Week, 45 minutes in Base and Build loading Weeks, 30 minutes otherwise, and none in an Anchor's Goal Event Week or Recovery.
   With a gym it is `strength-endurance` in those loading Weeks and `strength-maintenance` otherwise; without one, `bodyweight-strength` in Base, `bodyweight-power` in Build and `bodyweight-maintenance` otherwise.
   It goes on a hard day that has room for two sessions, which keeps hard days hard, or else on an easy day that is not the day before a hard or long session or a Goal Event, so it does not spoil the sessions that matter (Rønnestad and Mujika, 2014).
   When no day passes that, it goes on an easy day before a long session, but still never before a hard session or a Goal Event (`strength-before-long-session`).
   It goes there only when the Week keeps every long and hard session it would have without it and at least 95% of its Training Load, or all of it in a loading Week, whose load sets the training level every later Week aims from; otherwise the Week is filled without it.
   Rønnestad and Mujika protect the hard sessions, which strength the day before would blunt; keeping it off the day before a long session was only the engine's own caution, and the owner chose to give that up before giving up strength.
   Without even such a day the Week has none.
   From engine 1.21.0 strength looks for its day only once the hard-share cap in step 4 has taken out the hard sessions that do not fit, so a day the cap frees can take it.
   It keeps such a day only under the same rule as the day before a long session: every long and hard session the Week would have without it, and at least 95% of its Training Load, or all of it in a loading Week; otherwise strength looks for its day before the cap, as before 1.21.0, and the Week says the day it found would cost too much (`strength-turned-back`).
   A day the cap frees would otherwise hold an easy session, so strength there costs that time; across 10,000 random seasons ([#249](https://github.com/eriktisme/trainwise/issues/249)) engine 1.21.0 gave 2,902 more Weeks strength than looking before the cap with the same guard, and against 1.20.0 it lost 2,132 easy sessions, 51 long and 43 hard; the rule keeps long and hard sessions in the Week strength joins, so those are in other Weeks whose target moved or whose Monday followed the only day strength had.
   Strength never takes the only time a Week has for riding or running: a Week that would end with strength and nothing else, or with nothing at all once the trim took strength out with the easy sessions, is filled again without it, and says so (`strength-made-way`).
   A race counts as riding or running, so a race Week keeps its strength.
   Only a Week that holds no riding or running even without strength, because its target is below one easy session, keeps strength alone, since that is better than nothing.
6. **Easy sessions** on the remaining preferred days, spread as far from the busy days as they go, then on the second half of double days.
   Easy runs last 30 to 75 minutes and easy rides 30 to 120.
   Easy time no day can hold goes to the long session of its Sport, up to its cap, except in a Taper Week, which cuts volume: from engine 1.23.0, so a Taper whose running days a B race takes no longer piles them onto a three-hour long run a week before a marathon.

The Sports share the endurance minutes 60 to 40 between the Anchor's Sport and the other one when the other has a Goal Event of its own, and 75 to 25 when it only keeps aerobic fitness, as section 4.2 of the brief describes for marathon preparation.
An Athlete plans only the Sports of their Goal Events and of their recent Activities, so a runner who never rides gets no rides, except under a Restriction, below.

Workouts land only on preferred days, at most one a day and two on a double day, and a Week never asks for more than the Athlete's hours, scaled down when time off takes some of their days.
If rounding leaves a Week over its load limit or its hours, it is trimmed five minutes at a time from the longest easy session, then whole easy, long, strength and finally hard sessions go (`trimmed-to-ceiling`, `trimmed-to-availability`).
Once the Week is trimmed, its reasons are made to say what it ends with, from engine 1.18.0, without changing a Workout.
Each `hard-session` counts only the hard sessions the cap and the trim left, a strength session says whether its day is a hard day, the day before a long session or away from both, also across the Sunday into the next Week, and a long session trimmed under its least says so (`long-session-trimmed`) rather than `long-session`.
From engine 1.19.0 a Week whose strength session the trim took out says so (`strength-trimmed`), with the `limit`, `load` or `hours`, it was over when it went.

From engine 1.26.0 a Week with a day the Athlete trains never ends empty without a word.
A Week whose target is under one session, such as one with a single day left after time off, or whose trim took every session out, keeps one easy session of the least minutes, 30, in place of nothing (`shortest-session`, in place of `week-load`).
It goes on the first day the anchor's long session would, in the Athlete's Sports, anchor first, when the load limit, less what was already done, the Athlete's hours and the day's own limit all allow it.
Otherwise the Week says which leaves no room (`no-session-fits`): `load`, `hours`, or `days` when none of the Athlete's days takes one of their Sports, such as the days kept free after a race.
Strength alone still beats the one session, as it beats nothing.
Before, about one Week in 70 of random seasons ended empty while a day was free, and said nothing.
`golden/plans/one-day-free.txt` shows both: the novice starting on a Thursday after a big Tuesday and Wednesday, with only Saturday and an hour a week, whose first Week says there is no room, and whose holiday Week keeps one 30-minute run.

### Mobility

An Athlete who chose mobility gets one or two short sessions of holds a Week, 15 or 20 minutes each, from engine 1.29.0.
Mobility is the last thing placed, once the Week is filled, trimmed and given its one session, so it never takes time from riding, running or strength, and the Week's other Workouts are exactly those it holds without mobility.

- **Where.** On one of the Athlete's days that holds no other Workout (`mobility-session` with `after` `rest`), or else after its easy sessions (`after` `easy`), never beside a hard, long or strength session and never on a Goal Event's day.
  The second goes on a day not next to the first where one is free.
  A day an Interruption stops training, or whose Restriction is other than `easy-only`, takes none; `easy-only` keeps it.
- **How long.** `mobility`, 20 minutes, where the Athlete's hours for the Week, and the day's own limit, have 20 minutes left after the other Workouts, and `mobility-short`, 15 minutes, where only that is left.
- **None.** A Week with no such day, or too few minutes left, has none and says so (`mobility-no-room`, `limit` `days` or `hours`), as it does for strength; a Week with no day the Athlete trains says nothing.
- **Its Training Load** is worked out at 40% of the Threshold, lighter than a recovery spin, by our choice, so 20 minutes is 5.
  The Week's own Training Load leaves it out, so mobility never moves the training level or the load limit of the Weeks after, and checking a change counts neither its load nor a session for it on its day.
  A mobility session following another one on a day is no second session, so it needs no double day.
- **Missed.** A missed mobility session is not worth a Proposal, so planning drafts no Resolution for it, as [`planning`](../contexts/planning/README.md) describes.

An Athlete whose hours their riding and running already fill gets mobility only in their lighter Weeks; `golden/plans/mobility.txt` shows the time-crunched Athlete's season, with none under the sore foot's `no-running`.

## The load limit

No Week holds more Training Load than 10% above the busiest of the four Weeks before it, recent Activities counting for the Weeks before the plan.
Any Week may still hold two hours of easy training, so a restart from nothing is never stuck at zero, whatever the restart cap below says.
When the plan starts after a Monday, what the Athlete already did that Week counts towards its limit (`already-done`), and towards the busiest Week the next ones are limited by.
The Week's own Training Load is only its Workouts', as its minutes are, so the two describe the same training.
Before engine 1.25.0 it counted what was already done too, so a Week could read 2 hours planned with the load of 7.

The limit keeps the load of the last week close to what the Athlete has done over the last month.
Gabbett (2016) found injury risk rising sharply once a week's load passes about 1.5 times the average of the last four, and Nielsen and others (2014) found novice runners who raised their weekly distance by more than 30% over two weeks more often injured.
A 10% cap on the busiest recent week keeps well inside both.
It is the common "10% rule", whose evidence is weaker than its fame; we use it as a ceiling, not as the target, which grows at 7%.

## Interruptions and Restrictions

No Goal Event or Target overrides an Interruption or its Restriction: a Goal Event inside one is left out of the plan, as [The season](#the-season) says, unless only pain covers it.

- **No Workouts in the period.** A holiday, travel, busy time off, gear out of use, or an illness, injury or surgery without a Restriction, or with `no-training`, gets nothing at all, unless it names Sports Still Possible.
  Busy time off and gear out of use never carry a Restriction and are never until cleared.
- **Sports Still Possible.** Time off that is not medical may name the Sports the Athlete can still do on its days, `stillPossible`, such as running while travelling or while their bike is in for repair, as [`GLOSSARY.md`](../../../GLOSSARY.md) names them.
  The Athlete is healthy and keeps training, so those days plan only those of their own Sports, never one they do not train, and keep hard sessions, long sessions and strength (`sports-still-possible`).
  Away from home a day holds one session, even a double day; gear out of use leaves the Athlete's days as they are.
  The days do not count as time off: the training level does not drop and nothing restarts after them.
  A Week holding them sets the level the Weeks after grow from as the same Week without them would, which the engine plans a second time to know, so the level follows the Athlete's availability as in any Week, never the Sports the time off left out.
  The 10% step from the busiest recent Week still counts the load the Athlete really did, so the Weeks after a lighter Week grow from it and nothing missed is made up.
  In such a Week each Sport holds at most 10% more Training Load than its busiest of the four Weeks before, the same step that caps a whole Week, or an hour of easy training if that is more, since a Sport's load that jumps at once, running above all, is what injures people (Gabbett, 2016, on spikes in load against what was done in the weeks before).
  Its easy minutes stop there, so its long and hard sessions keep their shape, and the load of the Sport left out is dropped rather than piled onto the others (`sport-capped`).
  The scenarios `bike-out` and `travel-running` show both.
- **Until cleared** means nothing is planned from its first day to the end of the plan, whatever it allows, until the Athlete ends it.
- **A Restriction limits what is planned**, to easy sessions only, one a day even on a double day, with no long session and no strength, since the engine cannot know which part of the body is hurt.
  - `easy-only` plans easy running or cycling at their usual lengths.
  - `no-running` and `easy-cycling-only` plan easy cycling of at most 45 minutes a day.
  - A Restriction may plan a Sport the Athlete has no history in when it rules out all of theirs, such as easy cycling for a runner under `no-running` (`cross-training`).
  - Where two Interruptions overlap, a day follows both, so `no-running` and `easy-only` together leave easy cycling.
- **An easy restart.** After an illness, injury or surgery the next 7 days are easy only, without long sessions or strength, and after a holiday or travel of 3 days or more the next 3 days are easy.
  After busy time off training resumes as normal, unless the Athlete asked to ease back in afterwards, which gives the same 3 easy days after 3 days or more.
- **Nothing made up.** The training level drops to 90% after up to 3 days off, 80% up to a week, 70% up to two, 60% up to four and 50% beyond, and grows back at the usual 7% a Week.
  The days count in full, those before the plan starts too.
  The first full Week back is also capped at that share of the busiest of the four Weeks before the time off (`restart-capped`), so it never holds more than the Athlete was doing.

These return-to-training numbers are our own conservative choice; the brief asks for a progressive return, and no single source sets them.

## Pain

When the Athlete reports pain, the plan stops pushing, as section 7 of the [product brief](../../../PRODUCT.md) asks under Medical boundaries: no diagnosis, no training through possible injury, a professional when it may matter, and no Goal Event above safety.
A Pain Report, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it, is where it hurts from a closed list, how much and whether it changes how the Athlete moves; the input carries the recent ones as `painReports`.
`painEasings` turns each into a Restriction by a fixed rule, in `pain.ts`, so no model decides what is safe:

| The report                                                       | Restriction   | Days, its own day included | See a professional |
| ---------------------------------------------------------------- | ------------- | -------------------------- | ------------------ |
| Severe, changing how they move, in the chest, or lasting a week  | `no-training` | 7                          | yes                |
| Moderate, in the foot or ankle, shin or calf, knee, thigh or hip | `no-running`  | 5                          | no                 |
| Moderate in the back or upper body                               | `easy-only`   | 5                          | no                 |
| Mild                                                             | `easy-only`   | 3                          | no                 |

- **A copy on the phone.** The app says what to do the moment pain is reported, with no signal, from `painEasings` in [`@repo/contracts`](../../../packages/contracts/README.md), a copy of this rule; `pain.spec.ts` checks every report, and every pair of reports up to eight days apart, against it, so a change here is a change there too.
- **Reported again.** A report made while an earlier one's Restriction still runs carries the stricter of the two on for its own days, so reporting pain again lengthens a Restriction and never lifts it.
  Pain reported again a week or more after it began, each report at most a week after the one before, stops training and says to see a professional, even when every Restriction ran out before the next report.
- **Kept in every plan.** `planSeason` and `checkChange` treat each Restriction as an Interruption of its own, so every rule above keeps it and no Goal Event or Target loosens it.
- **A race inside it.** Pain does not take a Goal Event out of the plan, as the owner chose: the race stays, the training days around it ease, and the Goal Event Workout carries `confirm-race`, with the `pain` and the day it was `reportedOn`, so the app and the Coach can ask the Athlete whether they still race.
  `checkPlan` accepts a Goal Event inside pain alone; any other Interruption still takes it out.
  Its reasons name it as `pain` rather than `interruption`, so the app never looks for time off the Athlete never added.
- **The easy days after.** After `no-training` the next 7 days are easy without long sessions or strength, as after an injury; after the others the next 3 days hold no hard session, as after a holiday.
- **The Proposal.** `easePain(input, plan, pain, today)` drafts the changes that keep the plan inside the Restriction and its easy days, from `today.date` while `today.begun` is false, and from the day after once something today is done, since a Workout done today cannot be undone: each Workout a day no longer allows becomes an easy run or ride as long as the day allows, a ride where running is out, strength or a second session that day is taken out, and a Goal Event stays, marked `confirm-race`.
  Today's own Workout is only ever eased in place, the same session no heavier and no longer, or taken out, never swapped for a ride, and a Goal Event today always stays, at most marked `confirm-race`, so the change keeps today no harder as `keepsTodayNoHarder` asks; from engine 1.16.0, before which pain never reached today.
  Its reasons are `pain-eased`, with the place, severity, Restriction and days, `pain-lengthened` when it carries an earlier one on, and `see-a-professional` whenever the Restriction is `no-training`.
  The app words them, in fixed words that name no condition.

The places, severities and numbers are our conservative defaults, not from a single source, and wait for the owner to revisit them as the [Owner choices](#owner-choices) do.

## Missed Workouts

When the Athlete misses a Workout, TrainWise answers it with a Resolution, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it: skip it, replace it or reschedule it, and never crams it into the rest of the Week, as section 6 of the [product brief](../../../PRODUCT.md) asks.
`resolveMissed(input, plan, missed, today)` answers the Missed Workouts of a Week together, in day order, by a fixed rule in `missed.ts`:

- **Skip** an easy session, strength or a Goal Event (`not-made-up`), since easy volume is never made up, as after time off.
- **Reschedule** a hard or long session, as it was planned, in place of a later easy session of its Sport in its own Week, the earliest that fits.
- **Replace** it with its shorter version, as [Changing a Workout by hand](#changing-a-workout-by-hand) shortens one, when it does not fit as planned.
- **Skip** a hard or long session that fits nowhere (`no-room`), such as one missed on the Week's last day or one with no later easy session of its Sport.

A session put in a later one's place never adds to the rest of the Week: the Week's other later easy sessions are shortened five minutes at a time, longest first and never below 30 minutes, until the days after `today` hold no more Training Load and no more minutes than the plan had (`makes-room`).
The day keeps one session, so nothing doubles up.
Each change is checked as [Checking a change](#checking-a-change) does, with the later Weeks [built back gradually](#building-back-gradually) as a Proposal drafts them, and one that breaks a rule is not made.
The Missed Workout still stands on its day in the Version, so `checkChange` keeps a hard session placed after it a day apart from it, as it would from one done.
Only days after `today` change, since today's Workout may already be done.

Its Proposal's reasons are `missed-workout` for each Missed Workout, with its `date`, `sport` and `kind`, the `resolution`, and either the day it moves `to` and the `goalEvent` it builds towards, or `why` it is skipped.
The Workout put in another's place carries `rescheduled`, with the day it was missed, and for a replace `shortened` too.
A Week whose Missed Workouts are all skipped gets no Proposal; planning gives each Missed Workout `skipped`, with the same `why`, instead.
`golden/missed.ts` misses every fourth Workout of each Synthetic Athlete's season, answering each the morning after and approving it, and `missed.spec.ts` checks that no Week's later days ever hold more load or time, nor any day more sessions, than before; the time-crunched Athlete's season is in `golden/plans/missed.txt`.

## Workout Templates

Every Workout comes from a Workout Template in `templates.ts`, a proven structure whose repeats, durations and targets the engine sets.
A hard session grows through its Phase, from the fewest repeats in the first Week to the most in the last; recovery and taper Weeks use the fewest.

| Template                 | Structure                                                                                                                                                       | Basis                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `easy-run`               | Steady endurance running                                                                                                                                        | The easy volume of a polarised week (Seiler and Kjerland, 2006)                                                        |
| `long-run`               | Steady endurance running, grown towards the Goal Event                                                                                                          | Daniels, _Running Formula_; Pfitzinger and Douglas, _Advanced Marathoning_                                             |
| `tempo-run`              | 15 min warm-up, 20 to 35 min tempo, 10 min cool-down                                                                                                            | Pyramidal base work (Kenneally and others, 2018)                                                                       |
| `threshold-run`          | 3 to 5 x 6 to 8 min at threshold, 2 min jog                                                                                                                     | Daniels' cruise intervals, at most 10% of the week's running                                                           |
| `vo2max-run`             | 4 to 6 x 3 min at VO2max, 3 min jog                                                                                                                             | Daniels' interval pace, at most 8% of the week's running                                                               |
| `race-pace-run`          | 2 to 3 x 10 to 15 min at tempo, for a half marathon or longer                                                                                                   | Specific endurance in the last weeks (Pfitzinger and Douglas)                                                          |
| `endurance-ride`         | Steady endurance riding                                                                                                                                         | The easy volume of a polarised week                                                                                    |
| `long-ride`              | Steady endurance riding, grown towards the Goal Event                                                                                                           | Endurance for long events (Coggan and Allen, _Training and Racing with a Power Meter_)                                 |
| `sweet-spot-ride`        | 2 to 3 x 12 to 20 min at 88 to 94% of threshold power, 5 min easy                                                                                               | Base work for time-limited riders (Coggan and Allen)                                                                   |
| `threshold-ride`         | 2 to 3 x 8 to 15 min at threshold, 5 min easy                                                                                                                   | The brief's own example, 3 x 15 min; Coggan and Allen                                                                  |
| `vo2max-ride`            | 4 to 5 x 4 min at VO2max, 4 min easy                                                                                                                            | Short intervals for shorter events (Stöggl and Sperlich, 2014)                                                         |
| `threshold-test-run`     | 15 min warm-up, a 30 min time trial in three 10 min parts, 10 min cool-down; the last 20 min set the threshold pace                                             | A [Threshold Test](#offering-a-threshold-test), Friel's 30-minute time trial, whose last 20 minutes give the threshold |
| `threshold-test-ride`    | 15 min warm-up, 20 min as hard as the Athlete can hold, 10 min cool-down; 95% of its average power is the threshold                                             | A [Threshold Test](#offering-a-threshold-test), Coggan and Allen's 20-minute test                                      |
| `strength-endurance`     | 45 min: squat, Romanian deadlift, split squat, calf raise, plank, 3 sets of 6 to 12                                                                             | Heavy strength for running and cycling economy (Rønnestad and Mujika, 2014)                                            |
| `strength-maintenance`   | 30 min: squat and Romanian deadlift 2 x 5, calf raise 2 x 12, plank 2 x 40 s                                                                                    | Keeping strength through Peak and Taper (Rønnestad and Mujika, 2014)                                                   |
| `bodyweight-strength`    | 45 min, without a gym: Bulgarian split squat, single-leg glute bridge, push-up, single-leg calf raise, plank, side plank, 2 to 3 sets of 10 to 15 or 30 to 40 s | Single-leg work, so body weight alone loads each leg enough; see [Bodyweight strength](#bodyweight-strength)           |
| `bodyweight-power`       | 45 min, without a gym: Bulgarian split squat, jump squat, single-leg hip thrust, push-up, single-leg calf raise, side plank, 2 to 3 sets of 8 to 20 or 40 s     | Harder variations and jumps for Build (Spurrs and others, 2003; Saunders and others, 2006)                             |
| `bodyweight-maintenance` | 30 min, without a gym: Bulgarian split squat 2 x 10, single-leg glute bridge 2 x 12, single-leg calf raise 2 x 15, plank 2 x 40 s                               | Keeping strength through Peak and Taper, as `strength-maintenance` does                                                |
| `mobility`               | 20 min: hip flexor, hamstring, pigeon, quad and calf stretches 2 x 40 s on each side, child's pose 2 x 60 s                                                     | Our choice of static holds for the hips and legs running and cycling tighten; see [Mobility](#mobility)                |
| `mobility-short`         | 15 min: the same without the quad stretch                                                                                                                       | The same, where only 15 minutes are left                                                                               |

Every hard session starts with 15 minutes easy and ends with 10.
Training Load is hours times the share of the Threshold squared times 100, the scale Intervals.icu uses, so a planned Week compares with recorded ones.

### Strength Exercises

A strength Workout is a list of Exercises, as [`GLOSSARY.md`](../../../GLOSSARY.md) names them, each with its sets, the reps or seconds of each set, whether each set is done on each side, the rest after each set, and the weight.
The templates name each Exercise by a TrainWise key that never changes, such as `back-squat`, from the small catalogue in `exercises.ts`, which also holds its name and its Hevy `exercise_template_id`, so sending it to Hevy (#84) needs no guessing.

| Key                 | Name              | Sets in `strength-endurance` | Rest  | Hevy exercise                  | Hevy ID    |
| ------------------- | ----------------- | ---------------------------- | ----- | ------------------------------ | ---------- |
| `back-squat`        | Back squat        | 3 x 6                        | 180 s | Squat (Barbell)                | `D04AC939` |
| `romanian-deadlift` | Romanian deadlift | 3 x 6                        | 180 s | Romanian Deadlift (Barbell)    | `2B4B7310` |
| `split-squat`       | Split squat       | 3 x 8 on each leg            | 90 s  | Split Squat (Dumbbell)         | `20C1A3CB` |
| `calf-raise`        | Calf raise        | 3 x 12                       | 60 s  | Standing Calf Raise (Dumbbell) | `6DA40660` |
| `plank`             | Plank             | 3 x 40 s, without weight     | 60 s  | Plank                          | `C6C9B8A0` |

Hevy's API spec, at `https://developers.hevy.com/openapi.json`, gives no list of its built-in exercises, and `GET /v1/exercise_templates` needs an Athlete's key, so the IDs come from public copies of that list:

- `D04AC939`, `2B4B7310` and `C6C9B8A0` are in Hevy's own exercise list for its routine-building GPT, in [`hevyapp/hevy-gpt`](https://github.com/hevyapp/hevy-gpt), and `D04AC939` is the example in Hevy's API spec.
- All five are in two exports of `GET /v1/exercise_templates` that people published, [`johnson4601/AI_Fitness`](https://github.com/johnson4601/AI_Fitness) and [`SleepyPlaytapus/hevy-custom-routines`](https://github.com/SleepyPlaytapus/hevy-custom-routines), with these titles; the first also gives each one's type, `weight_reps` for all but the plank, which is `duration`.
- `20C1A3CB` and `6DA40660` are only in those two exports, not in Hevy's own list, so the first call with a real key should check them.

### Mobility Exercises

The mobility Templates hold their own Exercises, each held for time with no weight and 10 seconds' rest: `hip-flexor-stretch`, `hamstring-stretch`, `quad-stretch`, `calf-stretch` and `pigeon-stretch`, each on each side, and `childs-pose`.
Mobility stays on the phone and is never sent to Hevy, so they have no Hevy ID.

### Bodyweight strength

An Athlete who chose strength but has no gym gets bodyweight Workouts, so they still get the economy and durability that strength brings rather than none.
Strength training cut sports injuries to about a third in the meta-analysis by Lauersen, Bertelsen and Andersen (2014).
Light loads lifted close to failure build about as much muscle as heavy ones, though less maximal strength (Schoenfeld and others, 2017), so every leg exercise is done on one leg at a time, which by our reasoning about doubles the load each leg carries, and the reps are high enough to come near failure.
Base builds the foundation; Build swaps in harder variations and a jump, since plyometric training improved running economy in trained runners (Spurrs and others, 2003; Saunders and others, 2006); recovery Weeks, Peak and Taper keep it with fewer sets.
The exact sets, reps and rests are our choice within that.
None of these Exercises takes a weight, so none has one, and checking a change refuses only weights without a gym.

| Key                       | Name                    | `bodyweight-strength` | `bodyweight-power`    | Rest | Hevy exercise                  | Hevy ID    |
| ------------------------- | ----------------------- | --------------------- | --------------------- | ---- | ------------------------------ | ---------- |
| `bulgarian-split-squat`   | Bulgarian split squat   | 3 x 10 on each leg    | 3 x 12 on each leg    | 90 s | Bulgarian Split Squat          | `B5D3A742` |
| `single-leg-glute-bridge` | Single-leg glute bridge | 3 x 12 on each leg    |                       | 60 s | Single Leg Glute Bridge        | `CBC0D834` |
| `single-leg-hip-thrust`   | Single-leg hip thrust   |                       | 3 x 12 on each leg    | 60 s | Single Leg Hip Thrust          | `487B3755` |
| `jump-squat`              | Jump squat              |                       | 3 x 8                 | 90 s | Jump Squat                     | `70D4EBBF` |
| `push-up`                 | Push-up                 | 3 x 10                | 3 x 12                | 90 s | Push Up                        | `392887AA` |
| `single-leg-calf-raise`   | Single-leg calf raise   | 3 x 15 on each leg    | 3 x 20 on each leg    | 60 s | Single Leg Standing Calf Raise | `238BA231` |
| `plank`                   | Plank                   | 3 x 40 s              |                       | 60 s | Plank                          | `C6C9B8A0` |
| `side-plank`              | Side plank              | 2 x 30 s on each side | 2 x 40 s on each side | 60 s | Side Plank                     | `E3EDA509` |

All eight are in both exports above with these titles; `392887AA` and `C6C9B8A0` are in Hevy's own list too.
Hevy logs the Bulgarian split squat as `weight_reps`, with a dumbbell, and the rest as `reps_only` or, for the planks, `duration`; with no weight sent, the Athlete logs the split squat at body weight.

### Full-body strength

An Athlete whose Strength Focus is full body gets a full-body version of each strength template, from engine 1.22.0.
Each keeps its lower-body twin's minutes, days and Training Load, so it is placed, trimmed and eased exactly as that twin is, and only what the session holds changes.
It keeps the squat and Romanian deadlift, or with no gym the single-leg work, which carry the running and cycling economy, and trades the calf raises and split squats for a push, a pull and, in the longer sessions, a press.
The choice of those three is ours: one movement each way covers the upper body in the time a lower-body accessory took.

| Template                           | Instead of               | What it holds                                                                                                                                         |
| ---------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `full-body-endurance`              | `strength-endurance`     | 45 min: squat and Romanian deadlift 3 x 6, dumbbell bench press 3 x 8, dumbbell row 3 x 8 on each side, dumbbell overhead press 2 x 8, plank 2 x 40 s |
| `full-body-maintenance`            | `strength-maintenance`   | 30 min: squat and Romanian deadlift 2 x 5, dumbbell bench press 2 x 6, dumbbell row 2 x 6 on each side                                                |
| `bodyweight-full-body`             | `bodyweight-strength`    | 45 min: Bulgarian split squat 3 x 10, single-leg glute bridge 3 x 12, push-up 3 x 10, inverted row 3 x 8, pike push-up 2 x 8, plank 2 x 40 s          |
| `bodyweight-full-body-power`       | `bodyweight-power`       | 45 min: Bulgarian split squat 3 x 12, jump squat 3 x 8, push-up 3 x 12, inverted row 3 x 10, pike push-up 3 x 10, side plank 2 x 40 s                 |
| `bodyweight-full-body-maintenance` | `bodyweight-maintenance` | 30 min: Bulgarian split squat 2 x 10, push-up 2 x 10, inverted row 2 x 8, plank 2 x 40 s                                                              |

| Key                       | Name                    | Hevy exercise             | Hevy ID    | Where the ID is                  |
| ------------------------- | ----------------------- | ------------------------- | ---------- | -------------------------------- |
| `dumbbell-bench-press`    | Dumbbell bench press    | Bench Press (Dumbbell)    | `3601968B` | Hevy's own list and both exports |
| `dumbbell-row`            | Dumbbell row            | Dumbbell Row              | `F1E57334` | Hevy's own list and both exports |
| `dumbbell-overhead-press` | Dumbbell overhead press | Overhead Press (Dumbbell) | `6AC96645` | Hevy's own list and both exports |
| `inverted-row`            | Inverted row            | Inverted Row              | `425805F4` | Both exports only                |
| `pike-push-up`            | Pike push-up            | Pike Pushup               | `0EFE8162` | Hevy's own list and both exports |

The inverted row needs a bar or a sturdy table at hip height, which most homes have; the first export types it `reps_only`.
`golden/plans/full-body.txt` is the two-event Athlete with a gym and `golden/plans/bodyweight-full-body.txt` the chosen-sports Athlete without one, both with a full-body Strength Focus: beside `two-event.txt` and `chosen-sports.txt` only their strength sessions differ.

The weight comes from the Athlete's strength history.
The history should hold the Athlete's recent sets; which ones, and how far back, is the caller's choice, since the engine reads no clock.
From each set of 1 to 10 reps of an Exercise, the engine estimates the most the Athlete could lift once, with Epley's formula, the weight times one plus the reps over 30, and takes the best estimate.
It plans the weight that would leave two reps in reserve at the planned reps, rounded down to 2.5 kg, and never more than the heaviest of those sets.
So 100 kg for 5 reps plans 90 kg for 6.
A single counts as it is, since Epley's formula adds 3% to it.
A set of more than 10 reps is left out: the formula is unreliable there, and a light set of many reps would otherwise set the weight.
The cap means that 100 kg for 10, which Epley's formula puts at 105 kg for 6, plans 100.
A set with no weight or a negative one, or no reps, sets nothing.
Without history for an Exercise, it plans no number but a cue: a weight that leaves two reps in reserve, the reps-in-reserve scale Helms and others (2016) describe for setting load by feel.
Inventing a weight the Athlete never lifted could be far too heavy, so the engine never does.
An Exercise without weight, the plank and every bodyweight one, has none.

A plan an engine before 1.3.0 made holds each strength Workout's exercises as text, such as `back squat 3x6`, and Versions stored then still do, so the type admits both and `exercisesOf` answers the structured ones or null.

For sending them to Hevy (#84), two things the engine's shape does not say the same way Hevy does:

- A Hevy set has no field for each side, so an Exercise with `eachSide` must carry it in the routine exercise's notes, such as "each leg", or in the reps, as twice the reps.
- A dumbbell Exercise's weight, the split squat and calf raise here, is for each dumbbell, as Hevy records it; the history Hevy brings back is in the same terms.

### Changing one Workout's Exercises

`withExercises` changes the Exercises of one strength Workout at the Athlete's request, which the Coach drafts as a Proposal, as [Planning](../contexts/planning/README.md#changing-a-strength-workouts-exercises) describes.
It takes keys from the catalogue in `exercises.ts` that a strength template holds, never a mobility hold, or a `ListedExercise` from the Athlete's Exercise List in Hevy, and prescribes each new one itself: the sets, reps and rest a template of the Workout's own length gives it, or else the first template holding it, and a weight from the strength history as any other.
An Exercise it keeps stays as planned, and the Workout keeps its day, minutes and Training Load, so nothing else in its Week moves.
It refuses an unknown key, one from the list with no strength match, one the Workout does not hold, one twice, one with weights without a gym, none left, and more than six, the most any template holds; `exerciseChangeReason` gives the Proposal its `exercises-changed` reason.

An exercise from the Exercise List with a catalogue Exercise's Hevy ID is that catalogue Exercise.
Any other is planned under the key `hevy:` and its Hevy ID, with its Hevy title as its name, and `closestExercise` sizes it from the catalogue, from engine 1.30.0:

1. Only catalogue Exercises counted the same way: in reps for Hevy's rep types, such as `weight_reps`, `reps_only` and the bodyweight ones, or held for time for `duration` and `weight_duration`.
   One counted in distance, such as `distance_duration` or `short_distance_weight`, or whose muscle group is `cardio`, has no match, so a treadmill or a farmer's walk is never offered for a strength session.
2. Of those, leaving out mobility's holds, which have no Hevy type, the one of the same Hevy muscle group, then of the same part of the body, then lifted with a weight or not alike, then of the same equipment, the catalogue's order breaking a tie.
   The parts are legs (quadriceps, hamstrings, glutes, calves, abductors, adductors), push (chest, shoulders, triceps), pull (lats, upper back, traps, biceps, forearms) and core (abdominals, lower back); `full_body`, `neck` and `other` belong to none.
   The grouping and the order of the comparisons are our choice: the muscle group says most about how hard a set is, and the weight and equipment say what the gym needs.

It takes that one's sets, reps or seconds, and rest, but never each side, which Hevy's list does not say.
An exercise Hevy types `weight_reps` or `weight_duration` takes a weight, so it needs a gym, and its weight comes from the strength history under its own `hevy:` key, else the reps-in-reserve cue.
So Leg Press (Machine) is sized from the back squat, Goblet Squat from the split squat, Hip Thrust (Barbell) from the single-leg glute bridge, and Wall Sit from the plank.
Each such Exercise records the catalogue one it was sized from as `sizedFrom`, and the Workout carries an `exercise-sized-from` reason for it, naming both, in place of any it held before, so the Coach and the phone say why it has those sets.
The muscle group, equipment and type of each catalogue Exercise are as the first export above gives them.

### Targets from the Athlete's Zones

Each step has an intensity, from recovery to VO2max, with a band as a share of the Threshold in `intensity.ts`, close to Intervals.icu's default seven Zones.
The engine sets the band in the Athlete's own numbers: watts from the threshold power on a ride, a pace from the threshold pace on a run, and a heart rate from the threshold heart rate on both.
It names the Athlete's own Zone the band falls in, however many Zones they have, and the plan as text shows the Zone's own name where it has one, such as `Z2 Endurance`.
A Sport without a Threshold gets Workouts by feel, with `no-threshold`.

## Checking a change

A change to part of the plan, a Proposal, as [`planning`](../contexts/planning/README.md#proposals) keeps it, is offered to the Athlete only once the engine finds it breaks no rule.
`checkChange(input, before, after)` checks the plan with the change made and answers each rule it breaks that the plan did not already break, each a code and a day:

- `load-limit`, a Week over [the load limit](#the-load-limit) worked out again from the Weeks before it, and `hours`, a Week over the Athlete's hours;
- `hard-days-together`, a hard session the day after another hard session or a long one, or next to a Goal Event, as [Filling a Week](#filling-a-week) keeps them apart;
- `interruption`, a Workout or Goal Event in an Interruption that stops training, and `restriction`, one its Restriction does not allow, as [Interruptions and Restrictions](#interruptions-and-restrictions) sets out;
- `easy-restart`, a hard session in the easy days after time off, or a long or strength one after an illness, injury or surgery;
- `rest-day`, a Workout on a day the Athlete does not train, `too-many-on-day`, a second Workout on a day that is not one of their double days or that an Interruption covers, and `no-gym`, a strength Workout with weights without gym access, as [Filling a Week](#filling-a-week) keeps them.

It judges only what the change breaks, counting each Workout that breaks a rule, so a second one breaking it on a day that already did counts, while a Version an older engine made, which may break a rule this engine keeps, never blocks every change to it.
A Week already over its load limit or hours still may not grow: a change that raises its Training Load or minutes breaks that rule again.
`properties.spec.ts` checks that no plan `planSeason` makes breaks any of them, so a change is judged by what it breaks alone.
It decides nothing about a plan, so it needs no new engine version; a change to what it allows does.

### Building back gradually

A change that only takes load away, such as easing a Workout for pain or by hand, can leave the Week after it ramping faster than the load limit allows from the lower base, since that Week was planned from the old one.
The owner decided such a change is never refused for that: `buildBackGradually(input, before, after)` trims each later Week that is now over its new ceiling and was not before, the longest easy or long session first, five minutes at a time down to 30, then hard sessions to their Template's shortest, and marks each trimmed Workout `builds-back`.
Of two alike it trims the one on the earlier day, so the same change always gets the same trims, whatever order its Week holds them in.
Every Week from the change on is trimmed, the Weeks it touched too, but only the Workouts the change left as they were, never one it set; a Week that cannot fit without those stays over, so the change is refused.
A change that adds load to any Week gets no trims, so it is checked exactly as before.
The planning context adds the trims to every Proposal it drafts, so every drafter gets them.

## Changing a strength Workout by hand

An Athlete with Hevy may change a strength Workout's Exercises themselves, on the phone and offline, as [Planning](../contexts/planning/README.md#changing-a-strength-workout-by-hand) stores it.
The rules live in [`@repo/strength`](../../../packages/strength/README.md), so the phone and the server judge a change alike; the engine plans from the same catalogue and templates.

- **Sets and reps within a range.** Each strength Exercise has a range in `ranges.ts`: two to four sets, since two keep strength and four is about the most an endurance athlete recovers from before their next hard ride or run; and reps that stay in the band the Exercise is there for, 4 to 8 for the back squat and Romanian deadlift, which train heavy strength, and higher for single-leg and bodyweight work, which train the muscle's endurance and control; holds move in 5 seconds.
  An exercise from the Exercise List takes the range of the catalogue Exercise it was sized from.
- **A swap is sized as the engine sizes it.** A swap for one of the Exercise List gets the sets, reps and rest a template of the Workout's length gives its closest catalogue Exercise, as [above](#changing-one-workouts-exercises), and the close matches the phone offers first are those whose closest three include the one swapped out.
- **Within the Week's load.** Each Exercise carries an equal share of the Workout's planned Training Load, scaled by its sets times reps against what was planned; a change that adds load must keep the Week within `loadLimitOf`, its ceiling less what is done, which the Update carries as each Week's `loadLimit`, and `mostThatFits` tells the Athlete how much does.
  Taking load away is always allowed.

The change is no Version: the engine never sees it, and a Draft that plans the Workout's Exercises otherwise drops it.

## Liked and avoided exercises

`withPreferences` honours the exercises of the Athlete's Exercise List they like and avoid, as `PlanInput.exercisePreferences` carries them, from engine 1.32.0, in every strength Workout the engine plans, eases or offers as an option:

- A liked exercise takes the place of the Exercise whose key is its `closestExercise`, sized from it as any exercise from the list, with the reason `exercise-liked`; each liked one goes in once per Workout, oldest mark first.
- An avoided exercise, by its Hevy ID, a catalogue Exercise or one from the list, is never planned: the first of its `closestExercises` that is not avoided, needs no gym the Athlete lacks and is not in the Workout already takes its place, with the reason `exercise-avoided`, or the Workout goes without it.
- An Athlete may like at most `MOST_LIKES` exercises, five with a lower-body Strength Focus and six with a full-body one, the places of a session, which the planning context checks.

The `exercise-preferences` golden scenario likes Leg Press (Machine) and avoids the Romanian deadlift and the plank.

## Changing a Workout by hand

When a Workout does not fit the day, the Athlete can change it, and TrainWise offers only the ways the engine has checked, each a Workout Option, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it.
`optionsFor(input, plan, workout, today)`, or `optionsMaker(input, plan, today)` for many Workouts of one plan, which checks the plan once, drafts every option for one Workout and checks each with `checkChange`, after [building back gradually](#building-back-gradually) where it takes load away:

- **Move** it to each other day of its Week (`moved`, with the day it came from).
- **Swap** days with each other Workout of its Week (`swapped`), but not with the same session, alike in all but its day and reasons, since trading their days changes nothing the Athlete does.
- **Shorten** an easy or long session to two thirds of its minutes, rounded to 5 and never below 30, or a hard session to its Template's shortest intervals (`shortened`, with the minutes it had).
  It is offered only when it takes at least 5 minutes off (`LEAST_CUT_MINUTES`), the smallest step the engine ever changes a session's length by, since it rounds lengths to 5 and trims 5 at a time; a 46-minute tempo run whose shortest is 45 minutes is not worth asking the Athlete to accept.
- **Ease** a hard session into an easy one of its Sport, as long as it was but at most as long as an easy session may be, or a 45-minute strength session into the 30-minute one (`eased`, with the Template it had).

A moved Workout drops the reasons for its old day and a shortened one those for its length, since they no longer hold; an eased one also drops those for its hard work.
Nothing lands on `today` or a day before it, since today's Workout may already be done, so today's Workout may only move to a later day of its Week, which the planning context offers only while no Activity has stood in for a Workout of today; a Goal Event has none.
Each option carries its Week's Training Load and minutes once made, and the rules it would break, so the app can show why one is left out.
The Coach's options stay inside the Workout's Week, and choosing one drafts a Proposal of exactly its changes, as [`planning`](../contexts/planning/README.md#workout-options) describes.

With `until`, the last day in reach, the options are those the Athlete applies by hand on the phone: every day after today up to `until`, the end of next Week, in either Week, so a Workout may move into the next Week or back from it.
A move onto a day that already has a Workout is then a **share** (`share`, with `moved`), both kept on that day, so the app can ask whether to swap them or keep both; a plain move lands only on a day with nothing planned.
The rules are the same on both sides of a Week's edge, since `checkChange` checks the whole plan: a hard session moved to the Monday after a Sunday long run breaks `hard-days-together`, and one moved into a full next Week breaks `hours` there.
`withChanges` puts each changed Workout in the Week its new day falls in, and moves both Weeks' totals.
The engine checks a Week's hours, never the time on one day, so no day is refused for being too short.

Options are not part of a Version, so they need no new engine version: a Proposal stores its changes whole.
Their golden file, below, is still how a changed option is approved.

## Scenarios

An Athlete asking "what if?" gets an answer the engine planned, never a guess.
A Scenario, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it, is a what-if planned on a copy of the Athlete's inputs by the same `planSeason` that plans their real Season Plan; the planning context compares it with the plan as it is and can make it a [Proposal](../contexts/planning/README.md#scenarios).
`planScenario(input, change, plan, today)` takes the inputs from the current plan's first day, so with nothing changed it plans that plan again, and answers the inputs with the change made and the plan, or why it cannot be planned.
It changes nothing it is given.

- **More or fewer hours of a Sport** (`sport-hours`): the Availability's hours move by that many, and the Sport's share of the endurance time moves with them, the other Sport's shrinking or growing in proportion, so the hours go to that Sport.
  Hours for a Sport the Athlete does not train yet bring it in, starting from none of the time.
  The [load limit](#the-load-limit) still holds, so where the Week's Training Load, not the Athlete's hours, sets how much they train, more of one Sport means less of the other.
  It is refused under one hour a week (`too-few-hours`), and for fewer hours of a Sport the plan does not train (`sport-not-trained`).
- **Missing a week** (`miss-week`): busy time off from that Monday to its Sunday, ID `scenario`, so the week holds nothing and the restart after it is planned as after any time off, as [Interruptions and Restrictions](#interruptions-and-restrictions) describes.
  The week must be a whole week still to come (`week-not-ahead`), one of the plan's (`week-outside-plan`), and not already off (`week-off-already`).
- **Another Priority for a Goal Event** (`goal-event-priority`): the Goal Event with that Priority, so the season is worked back from its Anchors again, as [The season](#the-season) describes.
  It is refused for a Goal Event the inputs do not hold, one already past, one with that Priority already, and one inside an Interruption (`goal-event-during-interruption`), since no Priority trains through time off.
- **Another strength session** (`another-strength`): strength chosen alongside the Sports the plan trains where it plans none, or a second session a week where it plans one.
  The second is placed as the first is, on a hard day with room for two or an easy day away from the days that matter, with a day between it and the first; a week with no such day, or that trims it to its limits, keeps one.
  From engine 1.21.0 a Week whose two sessions would leave it no riding or running keeps one before it gives up both.
- **Less volume overall** (`less-volume`): each Week aims for that share of its usual target and of the Athlete's hours, while the training level each later Week grows from stays the usual one, so the cut never compounds.
- **Another Strength Focus** (`strength-focus`): every strength session built for that focus, from engine 1.22.0, as [Full-body strength](#full-body-strength) describes; it changes the Strength Focus in the inputs, so nothing else of the plan moves.
  It is refused when the plan holds no strength (`no-strength`) or already has that focus (`same-strength-focus`).

Moving a Sport's share, a second strength session and less volume need what no input of the Athlete says, so `planSeason` takes them as an optional `WhatIf`, which a Version never holds; without one it plans exactly as before, so every stored Version's input still gives the same plan.
The decisions it makes with one arrived in engine 1.20.0.
`golden/what-ifs.ts` explores every what-if for each Synthetic Athlete on the first day of their season into `golden/plans/what-ifs.txt`: only the Weeks it changes, before and after, with the Scenario's reasons and new trade-offs, or why it is refused, and the fingerprint covers it like a plan.

## Spotting a moved Threshold

Workouts are set from the Athlete's Thresholds, so a Threshold left behind by their fitness sets every Workout too easy or too hard.
`likelyThresholds(input)` spots a Threshold that recent Activities show has likely moved, so TrainWise can propose the new value, as [`planning`](../contexts/planning/README.md#threshold-proposals) offers it; it never changes one itself, and never from one Activity alone, as [`GLOSSARY.md`](../../../GLOSSARY.md) says.
Its input is the Athlete's today, each Sport's Thresholds with the day they were last set, and the Activities of the last six weeks with what [measuring](../contexts/providers/README.md#measuring-activities) found in them.

- **What each Activity says.** A ride's best 20 minutes of power points to a threshold power of 95% of it, as Coggan and Allen give it.
  A run that held the threshold heart rate, within 2.5 beats of it, for at least 10 minutes points to the pace it held there.
  Measuring keeps heart rate in bands 5 beats wide around multiples of 5, so each band counts by the share of its 5 beats inside that window, and the window stays centred on a threshold heart rate of 172 or 176 as it is on 175; from engine 1.25.0, before which a threshold heart rate off a multiple of 5 read only the band nearest it.
- **Drift.** Through a long even effort heart rate creeps up while pace does not, cardiac drift, so a tempo run, a long run or a race late in its course reaches the threshold heart rate at a pace below threshold, the commonest false sign of a slower Threshold.
  A run has drifted when the 5 beats just below or just above the window hold at least half as long as the window, at a pace within 3% of its pace there; in a threshold session the heart rates either side hold the warm-up's, the recoveries' or harder intervals' pace, but for the moments heart rate takes to catch up.
  Drift only ever makes a run look slower, so a drifted run still shows a faster Threshold, never a slower one; from engine 1.25.0.
- **Which way.** Best 20-minute power is only a floor, since an easy ride says nothing of a lower Threshold, so threshold power only ever moves up; a run's pace at the threshold heart rate moves the threshold pace either way, and evidence both ways moves it neither.
- **Several days.** A day counts once, by its strongest Activity, and only days after the Threshold was last set and within the last 42 days count.
  The Threshold has likely moved once at least 3 days each show it at least 3% past where it is, and the likely value is the third strongest day's, so two exceptional days alone never set it.
- **How sure.** 3 or 4 agreeing days make TrainWise moderately sure, `moderate`, and 5 or more highly sure, `high`.
- **What it moves.** Each likely Threshold carries the Activities that show it, newest first, and each of its Zones' ceilings in the Athlete's own numbers before and after.

- **A Threshold Test.** An Activity that carried out a [Threshold Test](#offering-a-threshold-test) to the end carries `thresholdTest`: the average speed and heart rate over its measured 20 minutes, a run's last 20 and a ride's effort, which planning reads from the test's step comparison.
  The newest one decides on its own, either way, with `high` confidence, as long as it was run hard: its heart rate averaged at least 95% of the threshold heart rate, `TEST_HEART_RATE_SHARE`.
  A 20-minute effort or the end of a 30-minute time trial sits at or above the threshold heart rate, so 95% leaves room for a heart rate a little low on the day, and a test held well below it, or with no heart rate or threshold heart rate to judge it by, counts only as an ordinary Activity.
  A ride's threshold power is its best 20 minutes times 0.95, so a test can lower it too; a run's gives the threshold pace from its speed and the threshold heart rate from its heart rate, each proposed on its own when it moved at least 3%.
  A test within 3% of the Threshold proposes nothing and counts as setting it on its day: `thresholdsConfirmed` gives that day, which keeps the Threshold from going stale and which a Forecast counts as its age; from engine 1.31.0.

It plans nothing, but a Threshold Proposal's answer stores the engine version so the decision can be replayed, so its golden file, below, is part of the fingerprint and a changed decision bumps the version, as for a plan.
Running power, a heart-rate Threshold from anything but a run's Threshold Test, and a first Threshold for a Sport without one are left out until a slice needs them.

## Offering a Threshold Test

A Threshold set long ago and not shown since by the Athlete's training may be far from where they are, and the ordinary evidence above needs efforts at threshold they may not be doing.
`thresholdTests(input, plan, ask)` offers a Threshold Test in its place, as [`planning`](../contexts/planning/README.md#threshold-tests) offers it as a Proposal.

- **Which Threshold.** `staleThresholds` finds each Sport with a threshold pace or power set more than 42 days ago, `TEST_EVERY_DAYS`, or on an unknown day, that `likelyThresholds` does not already propose, no hard Threshold Test confirmed in those 42 days, and no Threshold Proposal was answered for with evidence in them.
- **Where.** It replaces the first hard session of that Sport, `threshold-test-run` or `threshold-test-ride` in its place, from tomorrow to 14 days ahead, in a Base or Build Week that holds no Goal Event, so never in Peak, Taper or a race's Week.
  Today stays as it is, as every Proposal keeps it no harder.
  The change must pass `checkChange` and leave no rule broken on its day.
- **Making room.** The test is longer and harder than the session it replaces, so in a Week planned up to the Athlete's hours or load limit it would break them.
  Then the Week's later easy sessions are shortened five minutes at a time, the test's own Sport first, then the longest and earliest, never below 30 minutes, until the change passes; each carries `room-for-test`, with the minutes it had `from` and the test's day `on`, and the Proposal holds them with the test, so the Athlete sees the whole change.
  Only the hours or load limit of the test's own Week are made room for; any other broken rule, or easy sessions that cannot shrink enough, means no test that day.
- **When not.** Never while a Restriction covers any day from today to the test, never on a morning Readiness says `go-easier` or `easy-only`, and at most once a Sport in 42 days, whether it was approved, declined or let pass.
  Readiness is judged only on the morning it is offered, as for every Proposal, never again on the test's own day, when the easier day of [Readiness](#readiness) offers its own change.
- **Why.** The test Workout carries `threshold-test`, with `sport`, `measure` and `days` since the Threshold was set, absent when unknown, and the Proposal the same with `on`, the day it replaces.

Its work steps set no targets, since the Athlete holds them as hard as they can, and the run's 30 minutes are three 10-minute parts with no recovery between, so its last 20 minutes are told apart.
`threshold-test.spec.ts` checks it against every rule; the 42 days follow the six-week window the evidence above uses, and are revisited with the owner's first season.

## Race Week

In the seven days before an A or B Goal Event, and on the day itself, the Athlete gets its Race Week, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it: a Pacing Plan for each Target, what is left of the Taper, and a Fuelling Checklist.
`raceWeeks(input, plan, today)` works them out from 7 days before each A or B Goal Event the approved plan holds on the Goal Event's own day; a C Goal Event is trained through.
It needs no Forecast and reads only the plan, the Goal Events, the Thresholds and what limits the day, so it works for any Athlete with a Season Plan.

- **What limits the day comes first.** The Interruptions and the Restrictions of recent Pain Reports are read as they are now, whether or not the approved plan has caught up with them yet.
  Any Interruption but pain on the Goal Event's day means no Race Week, as it means no Goal Event in a plan.
  A Pain Report's Restriction on the day keeps the Race Week, since the race stays in the plan, but sets `confirm`, with the strictest report covering the day, the newest of equals, so a worse report asks again, with the day it was reported and the Restriction, and leaves out the stretch Target's pacing, so the app asks the Athlete whether they still race before it shows any pace, and never pushes them towards a faster time.
- **A moved Goal Event waits.** A Goal Event whose day differs from its day in the approved plan gets no Race Week until a plan for its new day is approved, so no Taper is built for the old day.
- **A run** gets a steady pace for each Target, minimum first and then stretch, and the elapsed time at every 5 km and at the finish, worked out from the finish time so the last split is the finish; past 200 km the splits are every 10 km or more, at most 40.
  Even pacing is the best plan for a run of this length (Abbiss and Laursen, 2008), and the app shows the Athlete's own Zone the pace sits in.
- **A Target to finish** is paced for finishing, `finishing`, at the middle of the endurance band, the pace of the plan's easy and long runs, with the heart rate of that band.
  Without a threshold pace it is paced by that heart rate alone, with no splits, and without either by feel.
  The engine's inputs hold no Activity's pace, so the Thresholds, which recent efforts set, stand in for the Athlete's recent easy and long efforts, as the owner chose.
- **A ride** gets the most effort for each stretch of hours, in watts from the threshold power and in heart rate from the threshold heart rate, with the Zone it sits in: the first hour 10 points of threshold power below the cap, the second 5 below it, and one cap for the rest.
  The cap comes from how long the Target takes, by Coggan and Allen's intensity factors for races: about 0.95 to 1.05 for up to an hour and 0.85 to 0.95 for two to four hours, so the cap is the low end of each, 95% up to an hour, 90% up to two and 85% up to four, and our own lower 80% up to six hours and 75% beyond.
  Each Target gets its own cap, so a stretch Target short enough to fall in a harder band than the minimum's says so, as `beyondMinimumBand`.
  A ride to finish is estimated at 25 km/h.
  The engine cannot tell whether a cap's watts reach a time Target, since it knows no body mass, position or course; the Forecast in #197 brings a power-to-speed model (Martin and others, 1998) that a later change could use to check it.
- **The Taper** is the plan's Workouts from today to the day before the Goal Event, each with the reasons it already carries, and any other Goal Event in those days, such as a C race; an earlier race's Recovery phase is left out, since it belongs to that race, except for a Goal Event raced inside it, which the days of its own Week lead into.
- **The Fuelling Checklist** is a list of steps, each a code, when it comes and its numbers, set by how long the Goal Event is likely to take: the minimum Target's time, or else the estimate, or for a run without a threshold pace the distance at 2.5 m/s.
  The app words each step as something to do, with no weighing and no calorie counting: grams of carbohydrate an hour are on every gel and drink's label.

| Code                       | When           | Comes            | Params                                                                                                    |
| -------------------------- | -------------- | ---------------- | --------------------------------------------------------------------------------------------------------- |
| `carbohydrate-days-before` | days-before    | Past 90 minutes  | `days`, 2                                                                                                 |
| `meal-evening-before`      | evening-before | Always           |                                                                                                           |
| `breakfast`                | morning        | Always           | `hoursBefore`, 3                                                                                          |
| `drink-before`             | morning        | Always           |                                                                                                           |
| `nothing-new`              | morning        | Always           |                                                                                                           |
| `carbohydrate-during`      | during         | Past 60 minutes  | `gramsLow`, `gramsHigh` an hour, `everyMinutes` 20, `practisedOnly` past 150, `perTake`, `takes`, `items` |
| `drink-during`             | during         | Past 60 minutes  | `millilitresLow` 400, `millilitresHigh` 800 an hour, `toThirst`                                           |
| `electrolytes`             | during         | Past 120 minutes |                                                                                                           |
| `recover-after`            | after          | Always           |                                                                                                           |

Carbohydrate during is 30 to 60 grams an hour up to two and a half hours, and beyond it 60 to 90 grams up to what the Athlete has practised in training, `practisedOnly`, since a gut that has not practised it may not take it.
The app says it as food first, since a label's grams are hard to add up on the move: `perTake` is how many gels or bananas, about 25 grams each, every 20 minutes come to, one at 60 to 90 grams an hour and half at 30 to 60.
`takes` counts the times to take some, every 20 minutes from the first 20 and none at the finish, and `items` the gels or bananas they come to, rounded up to whole ones, so a 3-hour ride takes 8 and a 75-minute run 2, three halves; the engine works the count out so the app and the Coach say the same number.
Drinking during is to thirst, `toThirst`, never a volume to force down, since drinking too much is a risk of its own.
These are general endurance guidance from the sources below, not medical or dietary advice, as section 7 of the [product brief](../../../PRODUCT.md) asks; the app says so, and an Athlete with a condition that changes what they may eat or drink follows their own professional's advice.
The table lives in `fuelling.ts`, which [a Workout's fuelling](#fuelling-a-workout) reads too, so the numbers have one source.

A Race Week is not stored: the planning context works it out again for each Update, as [`planning`](../contexts/planning/README.md#race-week) describes.
So, like the Workout Options, it needs no new engine version; `golden/race-week.spec.ts` renders each Synthetic Athlete's Race Weeks into `golden/race-weeks/<scenario>.txt`, seen from 7 days before each A or B Goal Event, with two more cases on the two-event Athlete: `pain-before-race`, a sore knee reported two days before the 10 km, and `timed-ride`, the sportive with a minimum and a stretch time.
A changed rule fails it until `-u` rewrites the files and a reviewer reads the diff.
Weather, the course's profile, the Athlete's own fuelling history and the Forecast are left out.

## Fuelling a Workout

A long run or ride is where the gut learns to take carbohydrate, so race day never asks for something the Athlete has not practised.
`workoutFuelling(workout)` gives a run or ride how to fuel it, from its planned minutes and the same table as the Fuelling Checklist above, as steps of the same shape, before, during and after:

| Code                  | When   | Comes            | Params                       |
| --------------------- | ------ | ---------------- | ---------------------------- |
| `meal-before`         | before | Past 60 minutes  | `hoursLow` 2, `hoursHigh` 3  |
| `carbohydrate-during` | during | Past 60 minutes  | As in the Fuelling Checklist |
| `drink-during`        | during | Past 60 minutes  | As in the Fuelling Checklist |
| `electrolytes`        | during | Past 120 minutes |                              |
| `recover-after`       | after  | Past 60 minutes  |                              |

A run or ride of 60 minutes or less, a strength Workout and a Goal Event get none; a Goal Event's own fuelling is its Race Week's.
Above 60 grams of carbohydrate an hour it is `practisedOnly`, as on race day, and the range does not build up week by week, since the long sessions themselves are the practice.
Like a Race Week it is not stored and needs no new engine version: the API works it out for each Workout it sends, as [`@repo/contracts`](../../../packages/contracts/README.md#updates) describes.

## Recovering from a race

The days after an A or B Goal Event should recover from the race the Athlete actually ran, not the one planned months before, since a marathon run in five hours costs more than one run in three.
The Season Plan already holds a Recovery phase sized by the Goal Event's distance, as [The season](#the-season) says; `recoverFromRace(input, plan, race, today)` makes the changes that size it to how long the race took, which the planning context offers as a Proposal, as [`planning`](../contexts/planning/README.md#recovery-after-a-race) describes.

- **How long.** `raceRecovery(race)` counts from the race's day: its Sport stays easy for 4 days an hour raced after a run and 1.5 after a ride, and after a run there is no running for 2 days an hour, each rounded up and kept between 2 and 28 days.
  That gives about two weeks easy and a week without running after a 3:30 marathon, and a week easy and four days without running after a 1:45 half, as the Recovery and running rules of [The season](#the-season) give those distances; a slower race gets more.
- **What changes.** From tomorrow to the end of it, in the race's Sport, a run in the days without running is taken out, and every hard, long or longer easy session becomes an easy one, no longer than the shortest easy session, 30 minutes, in the first half, and than the usual easy session, 45 minutes running or 60 riding, after it, so the Athlete builds back as a reverse taper does.
  Each changed Workout carries `recovering`, with the Goal Event and the day recovery ends, and the Proposal `race-recovery`, with the Goal Event, Sport, minutes raced and the days each part ends.
- **What stays.** A Goal Event, the days of a later Goal Event's Taper, the other Sport and strength stay as they are, so two close Goal Events keep what the Season Plan traded between them by Priority, as [Two close Goal Events](#two-close-goal-events) describes; easy riding after a marathon is the usual recovery anyway.
  When the plan already recovers enough, it makes no change, and no Proposal is offered.

Pfitzinger and Douglas give a marathon about two weeks of easy running before hard training and racing, built back with short runs; the hours, the halves and the caps are our conservative choice within that, revisited with the owner's first season.
Like a Workout Option it is not part of a Version, so it needs no new engine version; a Proposal stores its changes whole, and `recovery.spec.ts` checks the novice's half marathon and the marathon with a ride close behind against every rule.

## Forecasting a Goal Event

An Athlete wants to know how a Goal Event will likely go: what they could do today, and what they could do on the day if training goes as planned.
`forecastGoalEvent(input)` works out that Forecast, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it, for one Goal Event, always as a range with how sure it is and never as one number, since the brief says a Forecast must never read as a promise.
Its input is the Athlete's today, the Goal Event with a ride's course, each Sport's Thresholds with the day they were last set, the Athlete's weight, their Activities of the last 252 days with what [measuring](../contexts/providers/README.md#measuring-activities) found in them, how far each climbed and whether it was a race, the approved Season Plan, and how many of its Workouts were due and done in the four weeks before today.
It plans nothing and stores nothing; the planning context stores each Forecast with the engine version and its input, as [Forecasts](../contexts/planning/README.md#forecasts) describes, so its golden file is part of the fingerprint, as for a plan.

- **Efforts, for a run.** Each run of the last 42 days of at least 3 km counts whole when it was hard: its heart rate averaged at least 95% of the threshold heart rate, about what an hour's race holds, or it has no heart rate to tell.
  So does the pace a run held for at least 10 minutes at the threshold heart rate, read as for [a moved Threshold](#spotting-a-moved-threshold), as an hour's effort.
  Each is scaled to the Goal Event's distance with Riegel's formula, its time times the ratio of the distances to the power 1.06.
- **Efforts, for a ride.** Each ride's best 20 minutes of power points to a threshold power of 95% of it, as for [a moved Threshold](#spotting-a-moved-threshold).
  The ride's time is the time that power, held at a sustainable share of it, takes on the course with no wind: 100% of threshold power for an hour, 85% for 2 hours, 80% for 3, 76% for 4, 73% for 5 and 70% for 6, within the intensity factors Coggan and Allen give for events of each length.
  Speed comes from Martin and others' model of road cycling power, with a rolling resistance of 0.005, a drag area of 0.32 m², air at 1.225 kg/m³ and a 97.6% efficient drivetrain.
  The rider and bike weigh the Athlete's own weight plus 9 kg for the bike, its kit and bottles, our choice, or 85 kg in all when the Provider holds no weight.
- **A course.** The Athlete gives a Goal Event its course as its distance with its course type, Flat, Rolling, Hilly or Mountainous, or its exact total climbing, typed in, which outweighs the type, since TrainWise plans no routes, as section 14 of the [product brief](../../../PRODUCT.md) says.
  Each course type stands for a band of climbing per kilometre, `COURSE_BANDS` in `forecast.ts`, and the Forecast takes the whole band: its likely result climbs the band's middle, and its range widens by half the gap between the band's least and most, so a course type alone is never as sure as the climbing itself.

  | Course type | A ride, m/km | A run, m/km |
  | ----------- | ------------ | ----------- |
  | Flat        | 0 to 5       | 0 to 3      |
  | Rolling     | 5 to 10      | 3 to 8      |
  | Hilly       | 10 to 19     | 8 to 15     |
  | Mountainous | 19 to 30     | 15 to 30    |

  No coaching or grading body publishes one set of these bands, so they are our choice, anchored where a source exists.
  A ride turns Mountainous at about 19 m/km, Wahoo's ["100 feet per mile"](https://www.wahoofitness.com/blog/by-the-numbers-distance-and-elevation/) for "a route with a substantial amount of climbing"; the other ride bounds are ours, with the top near the steepest well-known sportives.
  A run's bands are lower, for the road runs TrainWise forecasts: trail grading such as [Campus Coach's](https://www.campus.coach/blog/analyser-parcours-prochain-trail) calls a trail rolling below 40 m/km and mountainous past 60, far above any road course, so the run bounds are ours too.
  A run's climbing costs it as much as ten times its metres on the flat, so a run is scaled by Riegel's formula over its distance plus ten times its climbing, as the [UTMB Index](https://www.utmb.world/utmb-index/info) counts effort, "distance km + (elevation profile/100)"; a run with no course stays on the flat, as before.
  The course climbs its total at 5%, about a typical road climb, descends the same again at no more than 54 km/h, braking for the bends, and is flat for the rest; a course too short for that climbs steeper, so a course is taken to end where it starts.
  The gradient, the descent's speed and the bike's weight are our choice, unsourced.
  A ride with no course given is forecast on the flat, as before 1.24.0, and a run with no course too.

- **Races.** An Activity the Athlete raced, one that carried out a Goal Event or that the Provider marks a race, says how they race against how they train.
  Each race of the last 252 days in the Goal Event's Sport is set against the likely time the efforts of the 42 days before it give for its distance and climbing, a device that recorded no climb counting as flat.
  Their average share moves the likely result of every later Forecast in that Sport by as much, never further than 5% either way, our choice, unsourced, so one odd day cannot swing it.
  A race counts only this way, never as an effort of its own, so it is not counted twice.
- **Today.** A day counts once, by its fastest estimate, and the efforts' likely result is the third fastest day's, so one or two exceptional days never set it.
  The Threshold, held for an hour and scaled the same way, is the other estimate, and the faster of the two counts, unless the Threshold is more than 90 days old, or of unknown age, and at least 3 days of efforts show where the Athlete is now: then the efforts alone count.
- **What the models reach.** Riegel fitted his formula to runs of about 3.5 minutes to about 4 hours, so a run under 1,500 m, or one likely to take over 4 hours, keeps its range but is always `low`, with a `beyond-model` gap.
  A run past the marathon, an ultra, and a ride likely to take over 6 hours on its course, past the table of held shares, get no range at all.
- **On the day.** Fitness is worked out as the app shows it, over the last 252 days from nothing, as in `condition.ts`.
  The approved Season Plan's Workouts after today take it, day by day, to the Goal Event, and the highest Fitness of its last 21 days counts, since a taper keeps the Fitness built before it (Mujika and Padilla, 2003).
  The likely result moves by a tenth of Fitness's share of change, but never further than 1% for every 4 weeks still to go, and never more than 5% in all; the tenth and both caps are our choice, unsourced, kept small so a plan never promises more than the evidence shows.
  Without a Season Plan, Fitness is taken to hold; with less than 126 days of history, three of Fitness's 42-day spans, the result does not move at all and a `short-history` gap says why.
- **The range.** Half its width is 2% of the likely result, plus 3% with only one or two days of efforts, or 6% with none, 2% when the Threshold was set over 90 days ago, on an unknown day, or is missing, and 2% for each unit of the natural log of how far the evidence was scaled: the ratio of the distances for a run, of the ride's hours to one for a ride.
  A race in the Sport takes 1% off, since it shows how training turns into a result, but never below the 2% it starts from.
  On the day adds 1% for every 4 weeks still to go, at most 6%, and 2% when under 80% of the plan's due Workouts were done, or 4% under half.
  A ride with no course given stretches its slow end alone by a further 20%, for climbs TrainWise does not know; its fast end does not move, since a flat course is already the fastest.
- **How sure.** `low`, `medium` or `high`, from points for the data: 2 for at least 3 days of efforts or 1 for one or two, 1 for a Threshold set in the last 90 days, and 1 for a plan followed at least 80% of its due Workouts, with none without a plan or with nothing due, less 1 for a Goal Event more than 12 weeks away.
  A race in the Sport adds 1.
  4 points make it `high` and 2 or 3 `medium`.
  A Goal Event with no efforts in its Sport, beyond Riegel's formula, or a ride with no course is always `low`, and one whose longest session falls short, with a short history, a course given only as its type, or a ride that climbs with no weight for the Athlete, is at most `medium`.
- **What it rests on, and what is missing.** Each Forecast carries its factors, its gaps and suggested improvements, each a reason code with its numbers, which the app words.
  The longest session in the Goal Event's Sport over the last 42 days should reach 75% of how long the Goal Event will likely take, capped by the plan's longest towards it, such as 90 of a half marathon's 120 minutes; one that does not is a gap.
  So are a plan followed loosely, an old Threshold or one of unknown age, no Threshold, few or no efforts, rides with no power, a short history, a ride's unknown course, a course given only as its type, and no weight for a ride that climbs.
  The course, as its type's band or its exact climbing, the Athlete's weight and the races it counted are among what it rests on, so the Athlete sees what the range came from.
- **The Targets.** Each Target is set against the range on the day: likely when the likely result reaches it, possible when only the fastest end does, and unlikely otherwise.
  While the longest session falls short, a Target is at most possible, a time as much as finishing, since the distance itself is in doubt.
- **Giving way to another Goal Event.** A Goal Event whose Taper the plan cut short for another close to it, or a B raced inside an A's Taper, carries `gives-way`, with the other `goalEvent`, the `taperWeeks` it gets of the `wanted` and `slowerBy`, from engine 1.23.0.
  Fitness alone never shows it, since the highest of the last weeks counts, so the likely result on the day is slower by 2% times the share of the Taper lost, our choice below the about 3% Mujika and Padilla (2003) found a taper typically adds.
  A Scenario that changes either Goal Event's Priority moves the other's Forecast with it, as `golden/plans/close-goal-events.txt` shows.
- **Nothing to go on.** With no efforts in the Sport and no Threshold, a Goal Event beyond the models, or one already past, there is no range at all: the Forecast is `none`, `low`, with the gaps that say why, rather than a guess.

Every number here is a documented default, our choice within what the sources give, or unsourced where it says so, and lives in `forecast.ts` rather than `rules.ts`, since it changes no plan.
The weather, the course's exact profile and the gain a taper itself brings are left out; a ride with no course given names it as a gap instead, with adding it as an improvement.

### Strong Point and Limiter

An Athlete wants to know what to work on for a Goal Event, not only how it will likely go.
From engine 1.33.0 each Forecast also carries its `judgement`: the Goal Event's Strong Point, what most helps the Athlete towards it, and its Limiter, what holds its Forecast back most, as [`GLOSSARY.md`](../../../GLOSSARY.md) names them, each with its numbers, and for the Limiter what would help.
The engine judges them, so the Coach explains them rather than inventing them, and the app's What to work on and the Forecast's Holding it back read the same judgement, so the two never disagree.

- **The candidates.** Each is set against what the Goal Event needs, as a margin: the share it is above that, or below when negative.
  - `long-session`: the longest session in the Sport over the last 42 days against the `neededMinutes` of `long-session-short` above, its longest over what it needs.
  - `threshold`: the Threshold's own time for the Goal Event, scaled as the Forecast scales it, against the Target's time, the minimum Target first and only a Target with a time; it names the pace or power the Target needs, Riegel's formula turned round for a run and the power that rides the course in that time for a ride.
  - `durability`: heart-rate drift over the latest 4 long sessions in the Sport of the last 42 days, a run of at least 60 minutes or a ride of at least 90, as [measuring](../contexts/providers/README.md#measuring-activities) finds it: how much heart rate rose over the second half for the same pace or power, against 5%, Friel's bar for aerobic decoupling, so its margin is 5% less the drift.
  - `consistency`: the share of the current Phase's judged Weeks that were [Kept Weeks](../contexts/planning/README.md#kept-weeks), against 80%, as for following the plan.
- **One of each.** The Limiter is the candidate furthest below what the Goal Event needs, the one that moves the Forecast most, and the Strong Point the one furthest above it, on equal margins in the order above; a candidate with no evidence, such as no time Target, no Threshold or no judged Week in the Phase, is left out.
  With every candidate met there is no Limiter, and with none met no Strong Point.
  Setting the margins side by side as shares is our choice, unsourced: a long run 20% short outweighs a drift 3% over its bar.
- **What would help.** The Limiter says what would, from the approved Season Plan's Workouts between today and the Goal Event: the first long session that reaches what is needed (`plan-reaches`), or else the plan's longest (`plan-longest`), the next hard session in the Sport (`next-hard-session`), the next long session (`next-long-session`), or the Weeks left in the current Phase (`keep-weeks`); with nothing in the plan, the general advice (`build-long-session`, `hard-sessions`, `steady-long-sessions`).
- **Waiting.** Nothing is judged until 3 Weeks of the plan have been judged, a long session in the Sport has its drift, and the Forecast has a range; until then the judgement is `waiting`, with the Weeks so far and what is missing, so the app says what it waits for rather than guessing.

Its input adds the Weeks of the approved Season Plan judged before today, `judgedWeeks`, and each Activity's `heartRateDrift`; an input stored before 1.33.0 has neither, and waits.
`golden/forecasts.ts` renders, after the Forecasts, each Synthetic Athlete's judgement at its fifth checkpoint with three Weeks kept and every session drifting 3%, then 8%, then with one Week behind it and no heart rate, so a reviewer sees each Strong Point and Limiter, and the waiting.

## Readiness

Each morning an Athlete wants to know whether today is a day to push or to ease off, and why.
`judgeReadiness(input)` works out that Readiness, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it, for today only: one of three words, `ready`, `go-easier` or `easy-only`, never a score, with the reasons and every part that led to it.
How a Goal Event will likely go is its [Forecast](#forecasting-a-goal-event), a separate thing.
Its input is today, the Athlete's Wellness of today and the 42 days before, each value with its Provider and whether it is plausible, and Form at the end of each of the 43 days before today, from `formBetween` in `condition.ts`, which works out Fitness, Fatigue and Form as the app does.
The [`wellness`](../contexts/wellness/README.md#readiness) context stores each Readiness with the engine version and its input, so its golden file is part of the fingerprint, as for a plan.

- **The parts.** Last night's sleep, this morning's resting heart rate and HRV, and Form as the Athlete woke, which is Form at the end of yesterday.
  Each answer to today's [Check-in](#asking-a-check-in) joins them as a part of its own, named for its question, with the answer and no value.
- **One source a part.** A part's values all come from one Provider and one measure, so HRV's RMSSD and SDNN, or Intervals.icu and the phone's own health data, are never mixed in one range: two devices often differ steadily, and a mixed range would read a usual morning as off.
  It reads the source with the newest plausible value; on the same day, the one with a Usual Range, so Readiness never goes blank while a source can judge, then Intervals.icu, as section 11 of the [product brief](../../../PRODUCT.md) trusts it most, then the one with the most history, then RMSSD over SDNN, and the Provider's name only last, so the choice never depends on the input's order.
  So Intervals.icu wins a morning both can judge, and a morning only the phone has yet is judged against the phone's own Usual Range, or reads `short-history` while the phone has too few days for one.
  A Provider can itself merge devices, as Intervals.icu does when an Athlete wears two, and Readiness cannot tell them apart.
  A value no body produces, `plausible` false, is left out.
- **Disagreeing.** When another Provider's value of the day a part shows sits more than an hour of sleep or more than 5 beats a minute from the one read, the part carries it as its `disagreement`, a data quality note, and the judgement still reads the first.
  HRV has no such threshold: RMSSD and SDNN are never compared, and neither are two sources of SDNN, for want of a default.
- **The Usual Range.** The middle 80% of the part's values of the 42 days before today, from the 10th to the 90th percentile, shown once at least 14 of those days have a value.
  It is widened around its middle to at least 30 minutes of sleep, 4 beats a minute, 5 ms of HRV or 5 of Form, so a very steady part, such as a resting heart rate of 49 to 51 that a watch reports in whole beats, never reads one beat more as off; the range shown is the widened one.
- **How far it can be trusted.** Each part says `today` when measured today against a Usual Range; `short-history` when measured today with too few days for one, with how many more it needs; `earlier` when its newest value is from one of the 7 days before, which is shown with its day but never judged; and `missing` when there is none.
- **Off.** A part measured today is off when it sits outside its Usual Range on the side that means less recovered: less sleep, a higher resting heart rate, a lower HRV or a lower Form.
  A long night, a high HRV or a low resting heart rate never counts against the Athlete.
  It is far off when it sits beyond the range's edge by more than half the range's width.
- **Held.** A resting heart rate or HRV off on each of the last 3 days, today included and against today's Usual Range, is held.
- **Feeling worse.** Answers worse than usual, or soreness that hurts, together count as one more part off, however many say so, and only beside a part measured off, each with `felt-worse`; never far off or held, so how the Athlete feels confirms what was measured and never decides alone or counts twice.
  An answer as usual or better counts for nothing, so feeling fine never lifts what was measured, and answers never make a judgement when there is too little to judge.
- **The judgement.** `easy-only` with a held part, three parts off, or two far off; `go-easier` with two parts off, or a resting heart rate, HRV or Form far off; `ready` otherwise, since one sign alone, which one day in ten brings by chance, is not enough.
  One far-short night alone stays `ready`, by the owner's choice: sleep goes easier only with a second part off.
  A held part adds `rest-if-unwell`, which the app words as easing off and taking time off if the Athlete feels unwell; Readiness never names an illness or diagnoses anything, as section 7 of the [product brief](../../../PRODUCT.md) asks.
- **Too little to judge.** Without one Wellness part measured today against its Usual Range, there is no judgement at all: `judgement` is null with `too-little-to-judge`, never a guess, and a missing part never reads as a bad one.

Each reason is a code with its numbers, which the app words: `off` and `far-off` with the `part` and its `position`, `held-off` with the `part` and `days`, `felt-worse` with the `part`, `rest-if-unwell` and `too-little-to-judge`.
Readiness only ever eases: it changes no plan itself, and the Proposal that eases a day from it, [an easier day](#an-easier-day), is checked against every rule a change must keep, so it can never override the engine's safety rules.
Every number here is a documented default, chosen conservatively, and lives in `readiness.ts` rather than `rules.ts`, since it changes no plan.

## Asking a Check-in

Most mornings what was measured says enough, so TrainWise asks the Athlete nothing.
`checkInFor(input)` decides whether today is a day an answer about how they feel could change what they do, and if so which questions to ask, from energy, soreness, motivation and perceived readiness, as section 7 of the [product brief](../../../PRODUCT.md) lists them.
Its input is what today's Readiness is judged from, today's Workouts of the approved Season Plan, the Interruptions and the recent Pain Reports.

- **A day it matters.** Only with a hard or long Workout today, since an easy one is easy whatever the answer.
  Never on a rest day, on a Goal Event's day, which the Athlete has trained toward and races whatever the morning says, or under any Restriction, from an Interruption or from pain, since that already keeps today easy.
- **Readiness unclear.** Only while Readiness is judged and is `ready` or `go-easier`: with too little to judge an answer judges nothing, and `easy-only` cannot ease further.
- **The parts in doubt.** A part is in doubt when it is measured off; a part only missing is not, since an answer adds to a part measured off and never stands in for one.
  Each question speaks to some parts: energy to sleep, soreness and motivation to Form, the load the Athlete carries, and perceived readiness to resting heart rate and HRV.
  Only the questions about a part in doubt are asked.
- **Could change today.** It asks only when answering every one of those questions worse would move today's word, from `ready` to `go-easier` or from `go-easier` to `easy-only`, so a day with nothing off, or one far off that already decided, asks nothing.
  The word is what changes today's Workout, through the Proposal that eases a day from Readiness (#177), and soreness that hurts reaches the pain rule whatever the word.
- **Once a day.** The engine decides for one day; the [`wellness`](../contexts/wellness/README.md#check-ins) context keeps each decision, so it is made once a day.

Its answer is null, or the questions with the doubts behind them, each a part and `off`.
Its questions never name an illness or ask about one: each asks how the Athlete feels against how they usually do.
`golden/plans/check-ins.txt` lists the mornings each Synthetic Athlete would be asked, as [Golden scenarios](#golden-scenarios) describes.

## An easier day

When Readiness says to go easier, today's hard session should become an easy one, rather than the Athlete pushing through it or skipping it without a word.
`easierDay(input, plan, readiness)` makes today easier on a morning judged `go-easier` or `easy-only`, and answers null on a `ready` morning, with no judgement, or with nothing hard or long today, since Readiness never adds load.
The planning context offers it as a Proposal, as [`planning`](../contexts/planning/README.md#easier-days) describes.

- **Each hard or long Workout of today** is changed by the first of these that keeps today no harder, builds back gradually and breaks no rule `checkChange` knows: made easier, as a [Workout Option](#changing-a-workout-by-hand) eases it but never longer than it was, shortened as one shortens it, by at least 5 minutes, or, as a last resort, swapped with the nearest later easy Workout of its Week on a day whose Availability and rules may hold that session, so it still happens later.
  A long session has no easier version, so it is shortened.
  Under `easy-only`, a hard session shortened stays hard, so that way is skipped.
- **Today no harder.** `keepsTodayNoHarder(plan, changes, today)` is the one rule both this and the planning context's `applyChanges` keep: a Goal Event of today stays, its reasons aside; any other Workout of today may only leave, for a later day or altogether, or be replaced in place by the same session, of its own kind or made easy, no heavier and no longer; only an easy Workout may arrive; and today's Training Load and minutes never grow.
- **Its reasons** are `readiness` with the `judgement` and the `day`, Readiness's own reasons as they are, and an `easier-day` for each Workout it changes: `change`, `eased`, `shortened` or `swapped`, the Workout's `sport` and `kind`, and its `minutes` after, with `from` for one shortened, and `to`, `withSport` and `withKind` for the day and Workout it swaps with; then a `trimmed` one, with the `date`, `from` and `minutes`, for each later long session building back shortens.
  The changed Workouts carry `eased-for-readiness`, `shortened-for-readiness` or `swapped-for-readiness` with the `judgement`, in place of the Option's own code; a Workout moved again keeps only its newest move.
- **Its swaps** name both Workouts of each, the one moved off today and the easy one brought onto it, so the planning context can store which one the other replaced.

Like a Workout Option it is not part of a Version, so it needs no new engine version; a Proposal stores its changes whole.

## Noticing what the Athlete should know

TrainWise should tell the Athlete what it notices before they ask, as sections 5.2 and 5.3 of the [product brief](../../../PRODUCT.md) ask, without telling them the same thing every day.
`noticeInsights(input)` answers what it notices today, each an Insight, as [`GLOSSARY.md`](../../../GLOSSARY.md) names it: its kind, a subject that tells it apart from another of its kind, such as a weekday or a Goal Event, and one reason, a code with its numbers, which the app words.
Its input is today, each day's Training Load since at least `CONDITION_DAYS` before, the stored Readiness judgements of the last 14 mornings, the days of the Missed Workouts of the 28 days before today, each Goal Event's latest Forecast with its weekly history, the Thresholds TrainWise proposes now, the A or B Goal Events raced in the last 42 days, `RACES_DAYS`, with how long each took, its Targets and its Forecast from before the race, whether a Goal Event is still ahead, and, for the Wins below, what the Athlete approved and did, and each Activity's Best Efforts.
It remembers nothing, so the same input always gives the same Insights; the [`coaching`](../contexts/coaching/README.md#insights) context runs it after each Update and keeps each Insight raised once until it is no longer noticed.

| Kind                      | Code                      | Noticed when                                                                                                                                                                                                                     | Why                                                                                                                                                                                                    |
| ------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fatigue-rising`          | `fatigue-rose-weekly`     | Fatigue at the end of each of the last 4 Weeks the Athlete finished, Monday to Sunday, was higher than at the end of the Week before, and by at least a tenth in all                                                             | [The season](#the-season) lightens every 4th Week of Base and Build, so Fatigue rising four Weeks in a row rose through a Week planned lighter; the tenth keeps a steady Athlete's noise out           |
| `threshold-moved`         | `threshold-likely-moved`  | A Threshold has [likely moved](#spotting-a-moved-threshold), as a Threshold Proposal offers it, by Sport and measure                                                                                                             | Every Workout is set from the Thresholds, so one left behind sets them all too easy or too hard                                                                                                        |
| `forecast-drifting`       | `forecast-slower`         | A Goal Event's likely result on the day is at least 2% slower than in the newest weekly Forecast at least 4 weeks before, and now misses a time Target, the minimum before the stretch                                           | 2% is the Forecast's own narrowest half-width, so a move inside its noise is not news, and four weeks is a block of training, long enough for Fitness to move                                          |
| `missed-workouts-pattern` | `weekday-missed`          | At least 3 Missed Workouts in the 28 days before today fall on one weekday, and that weekday holds at least half of all of them                                                                                                  | A weekday missed again and again says the plan and the Athlete's week disagree; the half keeps weeks missed whole, such as time off ill, from reading as a weekday's pattern                           |
| `low-readiness-mornings`  | `low-mornings-in-a-row`   | At least 3 mornings in a row, ending today, or yesterday before today is judged, were judged `go-easier` or `easy-only`; a morning ready, too little to judge or not judged ends the run                                         | One low morning in ten comes by chance, as [Readiness](#readiness) says; three in a row rarely do                                                                                                      |
| `race-recap`              | `race-recapped`           | An A or B Goal Event was raced in the last 7 days, `RECAP_DAYS`, by an Activity that carried out its Workout                                                                                                                     | The day after a goal race is when an Athlete is most likely to stop; the result against the Forecast and the Targets is what they want to know, and a week holds it through the first days of recovery |
| `next-goal-event`         | `recovered-nothing-ahead` | The newest race's [recovery](#recovering-from-a-race) has ended and no Goal Event is on today or later                                                                                                                           | The season they came for is over; another Goal Event ahead means the plan simply carries on to it                                                                                                      |
| `more-availability`       | `weeks-over-plan`         | An offer of more Availability waits, which planning makes once the two Weeks judged last were each done above 120% of their planned Training Load, as `moreAvailabilityFor` decides; never while `fatigue-rising` is noticed     | A Week far over plan is still kept, so the plan may hold less time than the Athlete has; while Fatigue rises the answer is rest, and overdoing it stays the Fatigue Insight's to say                   |
| `threshold-test`          | `threshold-test-offered`  | A [Threshold Test](#offering-a-threshold-test) waits, which planning offers for a stale Threshold, by Sport                                                                                                                      | A Threshold left behind sets every Workout too easy or too hard, and the test is how the Athlete finds where it is                                                                                     |
| `threshold-up`            | `threshold-raised`        | The Athlete approved a Threshold Proposal that raised a Threshold, in the last 7 days, by the Proposal                                                                                                                           | A faster threshold pace or a higher threshold power is the plainest sign the training worked                                                                                                           |
| `forecast-reached-target` | `forecast-reaches-target` | A Goal Event's likely result on the day reaches a time Target for the first time in its weekly history, after a week that missed it, in this week or the last, and still does                                                    | Only the first time, so a Target in reach from the start, or reached again after slipping, is not news                                                                                                 |
| `forecast-narrowed`       | `forecast-range-narrower` | A Goal Event's today range, as a share of its likely result, became at least 2 points narrower than in every week before, in this week or the last, and still is, by the week it did                                             | Only evidence narrows the today range, such as efforts, a fresh Threshold or a race, never the calendar, so it marks what the Athlete did; 2 points is 1% either side, the smallest step it moves by   |
| `milestone-reached`       | `longest-session-done`    | The plan's first long run or ride at its longest, the Milestone the app shows, was in the last 7 days and an Activity carried it out in full, not cut short, by Sport and day                                                    | A session done, not one planned, so it marks progress the Athlete made                                                                                                                                 |
| `phase-completed`         | `phase-ended`             | A Phase other than a Taper ended in the last 7 days, and an Activity carried out a Workout in its last Week, by its kind and last day                                                                                            | A stretch left behind is not marked as done; a Taper ends with its Goal Event, which speaks for itself                                                                                                 |
| `new-best`                | `best-set`                | An Activity of the last 7 days has a Best Effort faster, or a ride more power, than every one over the same distance or duration in the 365 days before it, while every run, or ride, of those days is measured, by the Activity | The same rule as the app's Bests, so the Win and the New marker agree: a tie beats nothing, nor does the first effort in a year, and an Activity not yet measured may hold the faster one              |

Their params:

- `fatigue-rose-weekly`: `weeks`, 4, Fatigue `from` at the end of the first Week and `to` at the end of the last, and `through`, that last Sunday.
- `threshold-likely-moved`: `sport`, `measure` (`power`, `pace` or `heart rate`), the `current` and `likely` values, rounded as a Threshold Proposal rounds them, `confidence` and `days`, how many days show it, and `by`, `test` when a Threshold Test shows it.
- `forecast-slower`: `goalEvent`, `which` Target, its `targetSeconds`, `likelySeconds` now, `wasSeconds` then and `weekOf`, the Monday of the Forecast it is set against.
- `weekday-missed`: the `weekday`, how many were `missed` on it, `allMissed` in the window and `days`, 28.
- `low-mornings-in-a-row`: `days` in the run, the day it began, `since`, and how many were `easyOnly`.
- `threshold-test-offered`: `sport`, `measure`, `days` since the Threshold was set, absent when unknown, and `on`, the day the test replaces, as its Proposal's `threshold-test` reason holds them.
- `weeks-over-plan`: `weeks`, 2, `weekOf`, the newer Week's Monday, `share`, the smaller share of plan done, and the hours a Week `from` and `to`, as its Proposal's `more-availability` reason holds them.
- `race-recapped`: the `goalEvent`, its `sport` and `resultSeconds`; with a Forecast, its `fastestSeconds`, `likelySeconds` and `slowestSeconds` on the day and whether the result was `faster`, `within` or `slower` as `forecast`; and `minimum`, `met` or `missed`, with `minimumSeconds` for a time, and the same for a `stretch` Target.
- `recovered-nothing-ahead`: the `goalEvent` raced last and the day its recovery ended, `recoveredOn`.
- `threshold-raised`: `sport`, `measure`, the value `from` and `to`, rounded as a Threshold Proposal rounds them, and `on`, the day the Athlete approved it.
- `forecast-reaches-target`: `goalEvent`, `which` Target, its `targetSeconds`, `likelySeconds` now, `wasSeconds` the week before it reached it and `weekOf`, the Monday of the week it did.
- `forecast-range-narrower`: `goalEvent`, the today range's `fastestSeconds` and `slowestSeconds` now, `wasFastestSeconds` and `wasSlowestSeconds` of the narrowest week before, and `weekOf`, the Monday of the week it narrowed.
- `longest-session-done`: `sport`, its `minutes` and `on`, its day.
- `phase-ended`: the `phase`, its `startsOn` and `endsOn`, and the `next` Phase's kind, or `none`.
- `best-set`: the `activity`, its `sport`, `running` or `cycling`, and its longest new best: the `measure`, metres for a run and seconds for a ride, its `value`, seconds or watts, the best it beat, `was`, and the day that one was set, `wasOn`, and `on`, the Activity's day; with `bests`, how many it set in all.

The last six are Wins, as [`GLOSSARY.md`](../../../GLOSSARY.md) names them, which `isWin` tells apart: each marks progress the Athlete made, never how much they trained.
A race recap is not one, since it can report a race that went badly, and neither is the question of what is next.
Each holds for a week from what it marks, `WIN_DAYS`, long enough for the Weekly Review, then passes, and is told apart by what it marks, such as the Threshold Proposal or the day, so the same thing is never noticed again.
`moreAvailabilityFor` is the rule [planning](../contexts/planning/README.md#more-availability) offers more Availability by: the two Weeks judged last, one after the other, each done above `OVER_PLAN_SHARE`, 120%, of its planned Training Load, while `fatigue-rising` would not be noticed; the hours are the minutes the plan held for each scaled by its share done, the smaller of the two, down to the half hour and at most 40, and nothing when that is no more than now.
The input holds each offer waiting, so the Insight holds exactly while one does.
For them the input also holds the Threshold Proposals approved in the last 7 days, the Phases of the Season Plan accepted last, and the day and Sport of each Workout an Activity carried out in the last 14 days, `DONE_DAYS`, so a Phase's last Week is still in it.
For a new best it holds each Activity of the last 372 days, `BESTS_DAYS`, with its Sport, Best Efforts and power curve, each null until measured and empty when measured with none, so every Activity of the last week has its whole year before it.
An effort faster, or more power, than `PLAUSIBLE_BEST` counts for nothing, as if never measured, so a GPS jump or a power spike never sets a best or hides a real one: a few percent past the world records for a run and about 20 to 40% past world-class power for a ride, such as a 10 km under 25:00 or more than 650 W for 20 minutes.
The limits are fixed rather than set from the Athlete's own Threshold or history, so a real breakthrough is never left out; any other false best the Athlete hides, and an effort they hid, alone, `hiddenEfforts`, or with its whole Activity, `bestsHidden`, counts nowhere, as [hidden bests](../contexts/training/README.md#hidden-bests) describes.

Every number here is our documented default, chosen to stay quiet rather than alarm, and lives in `insights.ts` rather than `rules.ts`, since none changes a plan.
An Insight is not part of a Version and stores no engine version, so it needs no new engine version and no golden file: the [simulated seasons](../simulation/README.md#checking-a-season) restate each rule with its limits written out, so a changed rule fails there until the check is changed with it.
The two about races are the exception: a simulated season recaps no race yet, so `insights.spec.ts` checks them instead.
Whether the Coach writes an Insight's words was settled as no: like everything else the engine says, the app words it from its reason code, and the Athlete can ask the Coach about it.

## Explaining itself

Every Week, Phase and Workout carries reasons, and the plan carries its trade-offs, each a code from `plan.ts` and its numbers, such as `ramp-capped(ceiling=287 busiest=261)` or `restriction(interruption=foot restriction=no-running)`.
They are structured so that Stage 2 can word them for the Athlete and translate them, and so a test can check them; no prose is stored.

What every code means, with the params it carries, is written down once in [`reasons.ts`](reasons.ts): a Workout's, a Week's, a Phase's, a trade-off's, a Proposal's, Readiness's, a Forecast's, and each rule a Workout Option breaks.
The Coach's instructions read them from there, and each table is typed by its codes, so a code without a meaning does not compile.
`reasons.spec.ts` checks that every reason the golden scenarios give is described in the table of the place it sits, with every param it carries: the plans', their Workout Options' and the rules those break, their Missed Workouts' and easier days', the Pain Reports', each day's Readiness, each Forecast's, and why a what-if was refused.

### Why each Workout

From engine 1.5.0 every Workout says what it trains, why it is on its day, and why it is as hard and as long as it is, so the app and the Coach can explain any Workout without guessing.
The planning context stores them in the Version with the rest of the plan, so a reason never changes after the fact, and an Update sends them to the phone, which puts them into words.
Each reason is one of the codes in [`reasons.ts`](reasons.ts), with the params it carries and what it says, written down there once so the Coach's instructions can read them too.
`purpose` comes first, and the golden scenarios check that every Workout has a `purpose` and a reason for its day, `preferred-day`, `double-day` or, for a Goal Event, `goal-event`.

`goal-event-during-interruption`, like `restriction` and `easy-restart`, names a Pain Report's Restriction by `pain` instead of `interruption`.
A Week whose long session came out shorter than its least, and was left out, carries `long-too-short`, with the `sport`, the `minutes` it would have had and the `least` it needed, from engine 1.12.0.
From engine 1.18.0 those `minutes` are the easy time of that Sport the Week holds once it is filled again and trimmed, so the phone never names more time than the Week's easy sessions show, and a Week that holds the least in easy time after all carries no `long-too-short`, since it would be false.
A Week that would hold strength but has none carries one reason why, from engine 1.19.0, judged on the Week as filled and trimmed, so the phone can say it.
A Week fully off carries none, since it holds nothing at all.
`reasons.ts` says what each of them means.
A Week reason says either what the Week aims for and why, such as `progression`, or what it holds, such as `strength-no-room`; once a Proposal changes the Week's Workouts, `weekReasonsAfterChange` in `reasons.ts` keeps only the first, as [`planning`](../contexts/planning/README.md#proposals) describes.

The real cause comes first: a trim, or the riding and running it made way for, that took strength out after it found a day, then time off or a race that took a day strength could otherwise have had, then a turned-back day, and only then no room.
A day only the trim frees, by taking out a long or hard session, says `strength-trimmed`, since strength on it would have been over the same limit.
Engines 1.19.0 and 1.20.0 also had `strength-day-freed`, for a day the hard-share cap or the trim freed after strength had found none; from 1.21.0 strength looks after the cap, so that day either takes strength or is turned back, and the reason is gone.

Before 1.19.0 a Week carried `strength-no-room` whenever strength found no day when it was placed, even where the cap then freed one, and nothing otherwise.
A Proposal answering Missed Workouts carries `missed-workout` for each, as [Missed Workouts](#missed-workouts) describes.

`goalEvent` and `interruption` are IDs, never names, so a reason carries no more of the Athlete's data than the plan already does and stays short enough for the phone.
Before 1.5.0 a Workout carried only its role, such as `hard-session`, and the reasons of its day, and `goal-event` named the Goal Event by its name; Versions stored then keep them as they were.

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
