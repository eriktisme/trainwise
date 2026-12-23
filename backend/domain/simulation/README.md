# Simulation

Made-up athletes with a realistic season of training, so every screen can be built and tested without anyone's real data.

A Synthetic Athlete is an Athlete flagged as made up from the moment it is made, and never shown as a real one.
Each comes from the roster with a body (a threshold pace, power and heart rate, a maximum and resting heart rate, a usual HRV and night's sleep) and a weekly pattern of sessions, and `simulateSeason` turns that into a season of Activities and the Wellness of each morning.
`syntheticThresholds` turns the body into the Thresholds and Zones of their Athlete Profile, with Intervals.icu's default seven Zones, so their profile reads like a connected Athlete's.
It is the first part of the simulation laboratory the [product brief](../../../PRODUCT.md) describes in section 15, and [Fast-forwarding a season](#fast-forwarding-a-season) runs one of them through the Training Engine day by day.

## The roster

| Key             | Who they are                                                                                                                                 |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `two-event`     | A 10 km race (A) and a 180 km sportive (B) about 10 weeks apart, on 6 to 9 hours a week, gym once, two weeks off ill                         |
| `novice`        | A first half marathon on 3 to 4 hours a week, running easy days too hard                                                                     |
| `time-crunched` | Free time that changes every week, from 3 to 9 hours, missing about 1 in 4 sessions, towards a 10 km (C) and a 100 km sportive (B)           |
| `rising`        | A runner and rider getting 8% faster and stronger over the season, with a 10 km race (B) within the week and a half marathon (A) in 12 weeks |

Their numbers and Goal Events are invented.
Each Goal Event is held a set number of days after the day seeding starts, the same number as in the Athlete's [golden scenario](../engine/README.md#golden-scenarios), so the two stay alike.
`rising`, which has no golden plan, holds the two that screens need most: one 5 days after the start that seeds them, given again whenever it has passed, for race week, and another 12 weeks away; the two-event sportive, about seven months away, is the far one.

## A season

`simulateSeason` makes the Activities of a number of whole weeks, Monday to Sunday where the athlete lives, ending at a given moment; none starts at or after it.
The last week is the one holding the moment just before the end, so a season ending as a Monday begins, as a fast-forwarded season's history does, has no empty week at its end.
Each session starts at its roster hour on its roster day in the athlete's own time zone, after daylight saving changes too, so `rising`'s Thursday evening ride starts on a Thursday evening in Sydney.
The same seed, end and number of weeks give the same Activities, IDs included, because every random draw comes from a source seeded by the seed and the athlete's key.
Each Activity's ID is a UUIDv7 whose time is when it started.

What a device would record follows from the body: pace and power rise with a session's intensity, heart rate with it, and Training Load is hours times intensity squared times 100.
A run also records its pace at each heart rate, as a watch does, in bands 5 beats a minute wide, which is how the engine [spots a moved running Threshold](../engine/README.md#spotting-a-moved-threshold).
A run of the roster's own pattern runs at its average pace after a 10-minute warm-up.
A run done from a planned Workout runs each of its steps at that step's own effort and pace, the warm-up, the work, the recoveries and the cool-down, so a threshold run's work shows its pace at threshold heart rate.
Heart rate drifts up through a run by 8% an hour, about 14 beats at 175, near what Coyle and Gonzalez-Alonso (2001) report for steady exercise; an effort's heart rate is its own 20 minutes in, as a 30-minute test sets the threshold heart rate from its last 20, so it starts a little lower and ends higher.
Each minute goes to the band its heart rate falls in, and a band holds at least 2 minutes, as measuring keeps them, so a long even run spreads over several bands at one pace, as a real one does, and the engine [leaves its drift out](../engine/README.md#spotting-a-moved-threshold).
Such a run covers what its steps do, so its bands add up to its whole distance.
A run's Best Efforts follow from its whole time by the Riegel relation below, so a shorter stretch inside it is a little faster, and a ride's power curve holds its best 20-minute power at 20 minutes, a little more for less time and about its average for an hour; a run without a distance and a ride without power have an empty list, as measuring leaves them.
That tests software and coaching decisions, not physiology, as the brief says.

An athlete with a `gain` gets faster and stronger week by week, by that share by the season's end, while their Thresholds stay as set from the body they started with.
So `rising`'s recent Activities show Thresholds past their own, and TrainWise [proposes the new ones](../engine/README.md#spotting-a-moved-threshold).

## Wellness

Each morning of the season, from its first Monday until `endsOn`, has the night's sleep, the resting heart rate and the HRV as RMSSD, in the shape a Provider sends them, so Readiness can be built and tested without anyone's real data.
A morning belongs to the day it is where the athlete lives, and the season's last one is in once it is 7:00 there.

They move with the training before them:

- a block harder than the athlete's Fitness, with their Fatigue of the last week above it, raises resting heart rate by up to a few beats and lowers HRV and sleep, and an easier week lets both come back;
- a hard or long session raises the next morning's resting heart rate by 1 to 3 beats and lowers its HRV by 5 to 15%: hard from its intensity, above 85% of the Threshold, or long from being bigger than their usual training day; an easy session leaves the morning within its noise;
- rest helps less than a hard block hurts, so time off ill never reads as fresh;
- an illness raises resting heart rate by up to 8 beats and lowers HRV by about a third, building over the three days before the time off and fading over the two weeks after; they sleep up to half an hour longer, not less.

Apart from training, sleep is longer on Saturday and Sunday mornings and a little shorter on Monday's, and about 1 night in 16 is short by 1.5 to 3 hours.
Day to day, resting heart rate varies by about 1.5 beats, HRV by about 10% and sleep by about 45 minutes, each one standard deviation, and resting heart rate and HRV move against each other, as a body's do.
On some nights the watch is not worn, so there is no sleep or HRV that morning, though there is a resting heart rate, and once a season, 4 to 10 weeks in, they are away for 3 to 5 nights with the watch left at home, so those mornings have nothing at all.

| Key             | What their wellness shows                                                                                                                                                                                                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `two-event`     | The illness: resting heart rate up about 6 beats and HRV down about a quarter in the week around it, back to usual or better the first week back, then up about a beat and HRV down about 8% for weeks as training builds back from nothing; since the illness falls on rest days, their mornings after a rest day average a higher resting heart rate than those after training over the whole season |
| `novice`        | No HRV ever, since their watch records none; a gentle build, so only the mornings after the long run stand out                                                                                                                                                                                                                                                                                         |
| `time-crunched` | The widest swings, following hours that change every week: the week after a hard week shows resting heart rate 1 to 2 beats up and HRV down about a tenth; the most nights not worn, 1 in 12                                                                                                                                                                                                           |
| `rising`        | The same week every week, so the mornings after the threshold run, the hard ride and the long ride dip and the rest come back                                                                                                                                                                                                                                                                          |

The tables in `wellness/` show each athlete's season week by week, and `wellness.spec.ts` fails when they move.
The numbers only need to move the right way by roughly the right amount: this tests coaching decisions, not physiology.
Wellness draws from a random source of its own, so a change to it never moves an Activity.

## Fast-forwarding a season

A developer can run a Synthetic Athlete's whole season through the Training Engine in seconds and read what TrainWise decided and why, so an engine change is reviewed against a season in which the plan meets what the athlete did, not only a plan made on one day.

```bash
pnpm --filter backend sim:season two-event --seed 1 --weeks 24
```

It prints the report; `--policy decline-all` answers every change no, and `--starts-on` moves the first Monday from 2027-01-04.
The same athlete, seed, weeks and engine give the same report, byte for byte, and a different seed gives a different one.

### How a season runs

`fastForward`, in `fast-forward/run.ts`, runs the planning context's own use cases, `draftSeasonPlan`, `approveProposal`, `answerMissedWorkouts`, `offerEasierDay` and the rest, against in-memory adapters of its ports, with the training context's matching and the wellness context's Readiness and Check-ins the same way.
So a season needs no Docker, and `fast-forward/run.integration.spec.ts` runs two weeks with the Season Plans and Proposals in Postgres instead, to show the two make the same decisions.
It reaches past each context's `index.ts` to its use cases, since `index.ts` binds them to Postgres and the real clock; nothing outside this folder and the tests does.

The season starts on a Monday, `--weeks` later comes the athlete's first Goal Event, and the season goes on to their last, with the roster's other Goal Events as far after the first as the roster has them, so it holds every race and the training between them.
Before it come 18 weeks of their usual pattern from [A season](#a-season), so the first plan starts from their history and Readiness has a usual range.
Their Thresholds start as Intervals.icu last set them, 40 days before the season, from the body they had then, so a Threshold Proposal can catch up with what they gained.
An athlete with a `gain` keeps gaining at the same rate after their first Goal Event, so `rising` is 8% faster by its 10 km and about 10% by its half marathon.
A run's work at threshold heart rate moves its pace, as a ride's best 20 minutes moves its power, so a faster runner gets a running Threshold Proposal once three days show it.
`rising`'s Base has only tempo runs, whose work sits about 10 beats below threshold heart rate, so its running Threshold moves only after its 10 km, raced near threshold, and the threshold runs of the Build after it.
On the first day the athlete asks for a Draft and approves it, as setting up does.
Each plan reads its history by each Activity's own day where the athlete is, as the planning context [dates it](../contexts/planning/README.md#drafts-after-a-change), so an athlete west or east of UTC gets the history a real one would.
The integration spec checks the first plan's history against the planning context's own reading of the same Activities, for an athlete in Los Angeles.

Each day runs on a simulated clock in the athlete's own time zone, from the roster, so today, the night and a begun day are theirs:

1. At 04:00 matching pairs yesterday's Activities with their Workouts and marks the rest missed, on a Monday the Week before is judged a [Kept Week](../contexts/planning/README.md#kept-weeks) or not, and each Missed Workout is answered as the jobs Worker would, then each Goal Event's Forecast is worked out.
2. At 07:00 the night arrives, [Wellness](#wellness) worked out from every session before it; Readiness is judged, a Check-in asked is answered `usual` for every question, and an easier day is offered when Readiness says to go easier.
3. The athlete opens the app, so the Update keeps each [Insight](../contexts/coaching/README.md#insights) as the API does, then the policy answers each waiting Proposal, then a waiting Draft.
   After an approval, matching runs and the open Missed Workouts are answered again, as after a real one.
   Then the policy answers each Threshold Proposal; an approved one is set at Intervals.icu, so the next plan and Forecast read it, as a mirrored copy would.
4. The athlete does each of today's Workouts as reliably as the roster says, 95% of them for `two-event`, 90% for `novice`, 75% for `time-crunched` and 97% for `rising`, at the time of day their Availability gives it, with what a device would record following from their body, as `recorded` makes it.
   A Goal Event is raced on its day, from 07:30, as `raced` makes it: its whole distance at an even effort, so matching pairs it with its Goal Event as it would a real race.
   A run's threshold pace is about what can be held for an hour, so its race pace follows the same Riegel relation the engine's [Forecast](../engine/README.md#forecasting-a-goal-event) scales a time by: about 102% of threshold pace for an athlete who runs a 10 km in 40 minutes, 98% for their half marathon and 94% for their marathon.
   A ride is raced at 80% of threshold power up to 100 km and 72% beyond, at the training rides' speed of 14 + 18 x intensity km/h, so its time differs from the engine's power physics.

The athlete is healthy throughout: `two-event`'s weeks off ill, and anything else life does, wait for scenarios to inject them.
`eventsOn` is where they will go, a list of events for each day, applied at the athlete's midnight before anything else, and `observe` hears every Observation as it happens, for a check of the season.
An event may keep the athlete from training that day, `rest`, or have them do each session longer than planned, `longer`, as `run.spec.ts` does for a block that keeps building through its lighter Week, so Fatigue rises four Weeks in a row.

### Reading the report

The header names the athlete, the seed, the engine version, the policy and each Goal Event with its Targets.
Then each Week has one line and then one line for each thing that happened, in order:

```text
Week 10 from 2027-03-08: planned load 352 at its start, 341 as each day began, done 341; 7 of 7 Workouts done; Fitness 44.5, Fatigue 49.8, Form -5.3
  Wed 2027-03-10  Readiness go-easier [far-off(part=resting-heart-rate position=above), off(part=hrv position=below)]; Check-in perceived-readiness=usual, then go-easier
  Wed 2027-03-10  easier day Proposal drafted [readiness(day=2027-03-10 judgement=go-easier), ..., easier-day(change=eased kind=hard minutes=50 sport=running)]
      2027-03-10/0 -> Wed 2027-03-10 running easy easy-run 50' load 39 [eased-for-readiness(from=tempo-run judgement=go-easier)]
  Wed 2027-03-10  approved the easier day Proposal: accepted
  Wed 2027-03-10  running easy easy-run 50' load 39 [eased-for-readiness(from=tempo-run judgement=go-easier)]: done 52' load 40
```

- The Week's line has the Training Load the plan held for it the morning it began, then the load of what was planned as each day began, after any change approved that morning, and what was done, with Fitness, Fatigue and Form at its end.
  A race's load counts in what was done but not in what was planned, since a Goal Event's Workout carries no load, so a race Week is done above its plan.
  The season ends on its last Goal Event, so its last Week stops there, marked `cut short on race day`.
- Each Workout says what was planned, any change a Proposal made to it, and what was done, or `not done`.
- Each Monday says whether the Week before was kept, with the Training Load done of the load planned as accepted Proposals left it, and the share; the season's last Week ends on its last day, so it is never judged.
- Each decision carries the engine's reason codes, as `code(param=value)`, with a Goal Event by its name and a Workout's ID left out; a Proposal lists its changes under it, each the Workout's key before and the Workout after.
- A ready morning with no Check-in is left out, and so is a Missed Workout Proposal already waiting or with nothing to answer.
- Each Insight raised, reopened or passed says so, with its reason code and what it suggests.
- Each Week ends with each Goal Event's Forecast that day: the likely time on the day, the range, how sure it is and each Target's outlook.
- The end of the season repeats each Goal Event's last Forecast before it was raced, with what it rests on and the minutes the race took, and counts the Season Plans approved, the Proposals drafted, approved and declined, the Workouts marked missed, the Kept Weeks of the Weeks closed and the Insights raised.

A healthy season mostly adapts through easier days and Missed Workouts: nothing drafts the whole plan again unless something it plans from changes, so its later Weeks keep the load they were planned with.

### Checking a season

Every fast-forwarded season is checked against the coaching rules an athlete trusts TrainWise to keep, so an engine change that breaks one fails the season rather than waiting for someone to spot it in the report.
`checkSeason`, in `fast-forward/checks.ts`, replays the season from what the athlete approved and reads what they were asked to do each day, and the report ends with its scorecard: each rule, `pass` or `FAIL`, and under a failure the Week, the day and the numbers that broke it.
A failed rule also fails `sim:season`, with exit code 1.

Each limit is written out in `checks.ts` rather than imported from the engine, so a change to the engine's own number fails here instead of moving the check with it.

| Rule                     | What it checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Why it exists                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changes-approved`       | Every Workout offered on a day, and nothing more, is what the approved Season Plan, with each approved Proposal's changes made, holds there, and a Version approved for a Draft holds the Draft's days after the day it kept up to                                                                                                                                                                                                                                                                                                                                                                                                            | Nothing changes the plan behind the athlete's back, as section 6 of the [product brief](../../../PRODUCT.md) promises                                                  |
| `load-ramp`              | No Week's load, as planned each morning, is over 10% above the busiest of the four Weeks before it, or two easy hours, each of those Weeks counted as the engine counts it: by the load done when it came before the first Week of the plan in force, and by the load planned from there on                                                                                                                                                                                                                                                                                                                                                   | [The load limit](../engine/README.md#the-load-limit) keeps the athlete clear of the load spikes linked to injury                                                       |
| `run-length`             | In each Season Plan the engine drafted, no run is over 10% longer than the longest of the 30 days before it, races left out, but one of 30 minutes or a hard one of up to 50                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | [This limit](../engine/README.md#how-long-runs-and-rides-get) keeps a runner clear of the jump in one run that went with more injuries                                 |
| `recovery-week`          | No more than three loading Weeks in a row, by the plan in force at each Week's end                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Every 4th Week of Base and Build is lighter, as [The season](../engine/README.md#the-season) plans it, and a redraft should not lose it                                |
| `within-availability`    | No Week asks for more minutes than the athlete's hours, and each Workout falls on a day they train, two only on a double day                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The plan fits the life the athlete told TrainWise about                                                                                                                |
| `interruptions`          | Nothing during an Interruption that stops training, no Goal Event inside time off, and under a Restriction one easy session a day, easy cycling of at most 45 minutes unless it is `easy-only`                                                                                                                                                                                                                                                                                                                                                                                                                                                | No Goal Event or Target overrides time off or an injury, as [Interruptions](../engine/README.md#interruptions-and-restrictions) says                                   |
| `pain`                   | From the day after a Pain Report, its Restriction kept as an Interruption's is, and a Goal Event inside it kept with `confirm-race`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | TrainWise never has the athlete train through possible injury, and asks before they race, as [Pain](../engine/README.md#pain) says                                     |
| `easy-restart`           | No hard Workout in the 7 days after an illness, injury, surgery or pain that stopped training, nor anything long or strength, and none in the 3 days after a holiday, travel or other Restriction of 3 days or more                                                                                                                                                                                                                                                                                                                                                                                                                           | Training comes back gradually after time off, as section 6 of the [product brief](../../../PRODUCT.md) asks                                                            |
| `readiness`              | No hard Workout on a morning Readiness judged `easy-only`, unless the athlete declined the easier day offered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Readiness only ever eases, and the athlete keeps the last word                                                                                                         |
| `missed-not-piled-up`    | Answering Missed Workouts never adds load or minutes to a later Week, nor a session to a later day                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Missed training is never crammed into the days after, as [Missed Workouts](../engine/README.md#missed-workouts) promises                                               |
| `taper`                  | In each Season Plan approved, each Goal Event in its span is planned unless an Interruption took it out, each Anchor gets its taper Weeks, 1 to 3 by the table in [The season](../engine/README.md#the-season), each aiming at no more than its share of the last loading Week's load (80, 65 and 45%, 70 and 50%, or 55%), and a B Goal Event gets a lighter Week                                                                                                                                                                                                                                                                            | An A race is what the season is for; a taper is only cut when the plan starts too late or another Goal Event close to it needs the Weeks, as the plan's trade-offs say |
| `rest-after-race`        | No running for 2 days after a run race, 4 after a half marathon, 7 after a marathon and 1 after a C race, in every plan approved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The legs recover from the pounding before running again                                                                                                                |
| `hard-share`             | In each Season Plan approved, hard sessions hold at most 40% of a Week's target load, outside the days it kept                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Most training stays easy, near the 80 to 20 split [Filling a Week](../engine/README.md#filling-a-week) cites                                                           |
| `week-not-empty`         | No Week of a plan approved holds only strength while it aims at one easy session's load or more, nor nothing at all outside Recovery while the athlete could train, unless it says no session fits                                                                                                                                                                                                                                                                                                                                                                                                                                            | A Week never ends empty because strength took its minutes, as #249 asks; below one easy session, strength alone beats nothing; an empty Week says why, as #272 asks    |
| `insights-where-noticed` | Each morning the athlete opens the app, an Insight is open for exactly what its rule holds for, worked out again from the season so far: Fatigue at the end of four Weeks in a row, a tenth up in all; a Threshold Proposal offered; a Forecast 2% slower than four weeks before that misses a time Target; three Missed Workouts on one weekday in 28 days, at least half of all; three low mornings in a row; a Threshold up for 7 days after its Threshold Proposal was approved; the other Wins are not restated, since the season observes no Phases, done Workouts, today ranges or Best Efforts, and the engine's unit tests hold them | Each Insight is told where it should be and nowhere else, as #231 asks                                                                                                 |
| `insights-once`          | No Insight is raised while one is open for the same kind and subject, or within 7 days of one passing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The athlete is not told the same thing every day                                                                                                                       |

`changes-approved` reads the plan as it replays the approvals, so a Proposal applied differently from how the planning context applies it fails it too.
`interruptions`, `pain` and `easy-restart` read the Interruptions and Pain Reports the plan in force was made or changed with, so a Proposal the athlete declined leaves its plan unjudged by them, as it does for `readiness`.
`hard-share` reads only whole plans the engine drafted: a hard session rescheduled after a miss stands beside the one missed, which still counts on its day.

The scorecard also lists each Goal Event's Forecast on the first and last day it was forecast, reported and not judged, since the simulation tests coaching decisions, not physiology.

`fast-forward/run.spec.ts` checks every Synthetic Athlete's season, and `fast-forward/checks.spec.ts` breaks each rule in a season made to break it.
The unit tests run seed 1 only, the default policy plus one season declining everything, while a Plan Version bug can show only in another season, after several approvals over weeks.
So the Seasons workflow, `.github/workflows/seasons.yml`, runs `sim:season` each night on `master` for every Synthetic Athlete, seeds 1 to 10, under every policy, and fails naming the athlete, seed and policy of each season that broke a rule, with its scorecard, on the run's page.
It needs no Docker and calls no paid service, and it is not a pull request check.
Run the same seasons locally with `.github/scripts/simulated-seasons.sh`, from the repository's root.
The two Insight rules live in `fast-forward/insight-checks.ts`, and the seasons raise each kind: `two-event` and `time-crunched` low mornings, `time-crunched` a weekday's Missed Workouts, `rising` a moved Threshold and a drifting Forecast, and `two-event` doing a block ever longer than planned rising Fatigue, which a healthy season following its plan never does.
Every season reaches its longest long session and completes Phases, and `rising` also raises a Threshold up and reaches a Forecast's Target, so each of those Wins is raised once there.
`rising`'s season keeps `recovery-week` although approving its first Proposal redrafts the plan, since its cycling Threshold moved: the redraft carries on the loading Weeks lived, as [The season](../engine/README.md#the-season) describes.

## In the local environment

`pnpm env:start backend` gives the local database the whole roster, each with 24 weeks ending at the moment of the first start.
Later starts keep the seasons they have, so a season does not move under a screen being built; `pnpm env:reset backend` makes fresh ones.

Each Synthetic Athlete belongs to a User.
By default that is a made-up one, such as `user_synthetic_novice`, which nobody can sign in as.
To open one in the app, sign in with a test User of your Clerk development instance and name it in `backend/.env`:

```bash
SYNTHETIC_ATHLETE_USERS=two-event=user_2abc,novice=user_2def
```

A User who already has a real Athlete, because they signed in before, stays real, and the start fails and says so: name another User, or reset.
The User is part of the seed, so a test account named after a first start gets a season of its own rather than the IDs the made-up User already holds.
If any Activity of a new Synthetic Athlete's season is not recorded, because its ID is taken, the seeding fails rather than leave a part season.
Each Activity is stored with its own day where the athlete lives, as an import from Intervals.icu stores it, so matching and a plan's history read it on the day they would for a real Athlete; one seeded before that gets those days with `pnpm env:reset backend`.
Their Wellness is written with the Activities under the Provider `synthetic` and the roster key as the account, so it is never taken for Intervals.icu's.
Each later start adds the mornings since the last one stored, up to that start's, simulated again from their stored Activities on the athlete's own clock, as the season's were, so the app always has this morning's and the days before never change.
Each User holds at most one Synthetic Athlete, and a pair that is not `key=user_id` is refused.

`seedSyntheticAthletes` writes through the athletes, training and wellness contexts' entry points, logged in as the Workers are, so row-level security holds as it does for a request and a job.
It seeds only the Synthetic Athletes it is given a User for, so a spec that needs one waits for no other season; each season comes from its own User, so leaving one out changes no other.
It writes Thresholds through the jobs Worker's login as `trainwise_mirror`, the one role that may, on every start, so a Synthetic Athlete seeded before Thresholds existed gets them too.
On every start it also keeps their roster time zone, as a phone sends its own, so the Coach and the plan count today where their season was lived rather than in the furthest-east zone TrainWise falls back on.
On every start it also works out each Goal Event's [Forecast](../contexts/planning/README.md#forecasts), today and on the same weekday of each of the 23 weeks before, since no job does for a Synthetic Athlete, so a screen has a season of history to draw.
On every start it also closes their [Weeks](../contexts/planning/README.md#kept-weeks) ended since the last, since matching, which closes a real Athlete's, never runs for them; a Synthetic Athlete does no training after the start that seeded them, so each of those Weeks with training planned is not kept.

On every start, a Synthetic Athlete gets each Goal Event of their roster entry that has none of its name on or after the start's day, with its Priority and minimum and stretch Targets, through the planning context's own `addGoalEvent` Command, and then a new approved Season Plan built towards them.
So a Goal Event that has passed comes back on its own, such as `rising`'s 10 km, so there is always a race within the week; a Goal Event still ahead never moves.
Each is dated from the start's day where the athlete lives, as their phone counts today, or from today when a spec seeds a season that ended earlier, so one is always ahead.
Its ID comes from the User, the roster entry, its name and its date, never from the day seeding runs, so seeding again never adds a second copy.

Each Synthetic Athlete also gets the Availability its roster entry gives, the same as its golden scenario's, and an approved Season Plan, unless they already have one and a Goal Event ahead.
Their first one starts on the Monday four Weeks before the Week of the athlete's own day of the start that seeds it, drafted and approved as of that Monday through the planning context's `seedSeasonPlan`, so its Weeks behind are judged as the start closes them and each Goal Event's [Strong Point and Limiter](../engine/README.md#strong-point-and-limiter) is judged from the first start, as for an athlete a month into their season.
A fresh Synthetic Athlete's season stops at that Monday, and from there they carry out that plan's Workouts as reliably as their roster entry says, as `fast-forward` does, each recorded as their watch would and named as it names them, such as Tempo run, and seeding matches those Activities to the Workouts, as the jobs Worker does for a real Athlete; so each Forecast counts most of the plan as followed, as the Coach then says, rather than nothing done.
Following the plan is the whole story: a Goal Event whose plan gives no session long enough to measure heart-rate drift, such as `time-crunched`'s 100 km sportive with rides of at most 80 minutes, waits for one, as it would for any Athlete; and `rising`'s first plan holds no hard rides, so its own hard sessions no longer show a Threshold that moved up, which `threshold-proposals.integration.spec.ts` adds back for itself.
`seedTestSeason`, a Command only the local API accepts, gives a signed-in Athlete with no approved plan the `two-event` season, with its Availability, the same way, in their own time zone, so `maestro/what-to-work-on.yaml` sees a judged Strong Point and Limiter from a new test Athlete of its own, with no Clerk User to name.
A later one, after a Goal Event passed, starts on that day, through the planning context's own Commands.
That Season Plan is built towards their Goal Events, as a real Athlete's is.
The jobs Worker never drafts for a Synthetic Athlete, since it acts for an Athlete only through `asRealAthlete`, so seeding is how their Season Plan is made; `pnpm env:reset backend` makes a fresh one.
