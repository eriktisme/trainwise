# Training Engine

An Athlete gets a Season Plan built for their Goal Events and the time they really have: Phases from Base to Taper, each Week filled with Workouts that fit their days and hours, and nothing planned while they are ill, injured or away.
The Training Engine is the rules-based part of TrainWise that makes that plan, as the [product brief](../../../PRODUCT.md) asks in section 5.1, so the Coach can explain a plan but never invent one.

It is a pure TypeScript library.
It reads no database, network, clock or randomness, so the same inputs and the same engine version always give the same plan.
It imports nothing from a context: it defines its own input types, and a context that calls it maps its records onto them.
Every decision carries a reason, a code and its numbers, so Stage 2 can show the Athlete why.

This first version plans; it does not yet adapt to what happened, store a plan or send Workouts anywhere, as [What it leaves out](#what-it-leaves-out) lists.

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
})
renderPlan(plan) // the plan as text, one Workout to a line
```

The inputs mirror the contexts' shapes on purpose, so the mapping is a copy, but the engine does not depend on them:

- **Goal Events**: date, Sport (running or cycling), distance, Priority A, B or C, and the minimum and stretch Targets.
- **Availability**: hours a week, preferred days with times of day, double days and gym access.
- **Interruptions**: type, first day, last day or until cleared, and a Restriction from the closed list.
- **Thresholds and Zones**: threshold pace, power and heart rate per Sport, and the Zones as ceilings, often seven of each, as Intervals.icu keeps them.
- **Recent Activities**: the day and the Training Load of each, for where the Athlete's training stands.

The Season Plan that comes back holds Phases, each made of Weeks, each holding Workouts with their steps and targets, plus the trade-offs the season makes.

## The season

The season is worked back from its Anchors: each Anchor is the Goal Event a stretch of the Season Plan is built towards, as [`GLOSSARY.md`](../../../GLOSSARY.md) defines it.
Every A Goal Event is an Anchor.
A B or C Goal Event after the last A becomes one too, so a season that ends on a B sportive still builds towards it.
Without any Goal Event the engine plans 12 Weeks of Base in the Sport the Athlete trained most.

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
- **C Goal Events** are trained through: the day before and the day after are easy, and the race counts as one of the Week's hard sessions.
- **After a running Goal Event** there is no running for 7 days after a marathon, 4 after a half marathon and 2 after a shorter race, while cycling may go on.
  Easy cross-training in the first week after a marathon is common coaching practice; the exact days are our choice.
- **Two A Goal Events too close together** are allowed, as the planning context promises.
  The Recovery after the first is cut short, then the second's Taper, and the plan says so in its trade-offs, as `recovery-cut-short`, `taper-cut-short` and `a-events-compete`, rather than refusing.
  The second Goal Event is then raced on the fitness built for the first.

Inside Base and Build, every 4th Week is a recovery Week at 65% of the training level: three loading Weeks, then one lighter one, the most common pattern in periodisation (Bompa and Haff, _Periodization_).
Time off counts as the rest a recovery Week would have given, so a recovery Week that falls straight after 4 or more days of an Interruption becomes a loading Week (`rest-already-taken`).

## Filling a Week

Each Week gets a target Training Load from the training level, which is the Training Load of the last full loading Week, or the average of the four weeks before the plan to start with.
A loading Week aims 7% above it, a Peak Week holds it, and recovery, taper and B Goal Event Weeks take their share of it.
Then the Week is filled, in this order:

1. **Long sessions** on the weekend where the Athlete has it: the long run on Sunday and the long ride on Saturday, or the nearest preferred day.
   The Sport of the Anchor gets one wherever a day allows it, but not in its Goal Event's Week or in Recovery; the other Sport gets one once it has 150 minutes in the Week.
   A long run takes 30% of the Week's running, or 40% below 5 hours of running, since a runner on little time needs a larger share to reach the distance (Daniels' _Running Formula_ keeps it near 25 to 30% for higher mileage; beginner half-marathon plans let it reach 40% and more).
   It grows to at most 90 minutes for a 10 km, 120 for a half marathon and 180 for a marathon, and a long ride to 210, or 330 for a ride of 150 km or more; in the other Sport, to 75 minutes running or 150 riding.
2. **Hard sessions**, counted across running and cycling together: 1 in Base, 2 in Build, Peak and the Taper Weeks before the Goal Event's own, 1 opener in that Week, 1 in a recovery Week or a B Goal Event's Week, and none in Recovery.
   Below 4 hours a Week it is never more than 1.
   With both Sports, the first goes to the Anchor's Sport and the second to the other.
   This keeps the hard work to one or two sessions in five to eight, near the 80 to 20 split of easy to hard that Seiler and Kjerland (2006) found in well-trained endurance athletes, which Stöggl and Sperlich (2014) and the review by Kenneally and others (2018) support.
   Base is pyramidal, with tempo and sweet spot work, and Build and Peak polarised, with threshold and VO2max intervals.
3. **Keeping hard days apart.** Hard days have at least one day between them, across both Sports, across the end of a Week, and around a Goal Event, which counts as a hard day.
   Where the days do not allow that, the Week gets fewer hard sessions and says so (`hard-sessions-reduced`).
   Hard days also keep away from the long sessions where the days allow.
4. **Most of the Week stays easy.** Hard sessions hold at most 40% of the Week's target Training Load; the last ones go until they do (`hard-share-capped`).
5. **Strength**, with gym access: once a Week, 45 minutes in Base and Build loading Weeks, 30 minutes otherwise, and none in an Anchor's Goal Event Week or Recovery.
   It goes on a hard day that has room for two sessions, which keeps hard days hard, or else on an easy day that is not the day before a hard or long session or a Goal Event, so it does not spoil the sessions that matter (Rønnestad and Mujika, 2014).
   Without such a day the Week has none (`strength-no-room`).
6. **Easy sessions** on the remaining preferred days, spread as far from the busy days as they go, then on the second half of double days.
   Easy runs last 30 to 75 minutes and easy rides 30 to 120.

The Sports share the endurance minutes 60 to 40 between the Anchor's Sport and the other one when the other has a Goal Event of its own, and 75 to 25 when it only keeps aerobic fitness, as section 4.2 of the brief describes for marathon preparation.
An Athlete plans only the Sports of their Goal Events and of their recent Activities, so a runner who never rides gets no rides.

Workouts land only on preferred days, at most one a day and two on a double day, and a Week never asks for more than the Athlete's hours, scaled down when time off takes some of their days.
If rounding leaves a Week over its load limit or its hours, it is trimmed five minutes at a time from the longest easy session, then whole easy, long, strength and finally hard sessions go (`trimmed-to-ceiling`, `trimmed-to-availability`).

## The load limit

No Week holds more Training Load than 10% above the busiest of the four Weeks before it, recent Activities counting for the Weeks before the plan.
Any Week may still hold two hours of easy training, so a restart from nothing is never stuck at zero.

The limit keeps the load of the last week close to what the Athlete has done over the last month.
Gabbett (2016) found injury risk rising sharply once a week's load passes about 1.5 times the average of the last four, and Nielsen and others (2014) found novice runners who raised their weekly distance by more than 30% over two weeks more often injured.
A 10% cap on the busiest recent week keeps well inside both.
It is the common "10% rule", whose evidence is weaker than its fame; we use it as a ceiling, not as the target, which grows at 7%.

## Interruptions and Restrictions

No Goal Event or Target overrides an Interruption or its Restriction.

- **No Workouts in the period.** A holiday, travel, or an illness, injury or surgery without a Restriction, or with `no-training`, gets nothing at all.
- **Until cleared** means nothing is planned from its first day to the end of the plan, whatever it allows, until the Athlete ends it.
- **A Restriction limits what is planned.** Under `easy-only` the engine plans easy running or cycling; under `no-running` and `easy-cycling-only`, easy cycling only.
  Each is at most 45 minutes a day, on at most one session a day, with no strength under any Restriction, since the engine cannot know which part of the body is hurt.
  Where two Interruptions overlap, a day follows both, so `no-running` and `easy-only` together leave easy cycling.
- **An easy restart.** After an illness, injury or surgery the next 7 days are easy only, without strength, and after a holiday or travel of 3 days or more the next 3 days are easy.
- **Nothing made up.** The training level drops to 90% after up to 3 days off, 80% up to a week, 70% up to two, 60% up to four and 50% beyond, and grows back at the usual 7% a Week.
  The first full Week back is also capped at that share of the busiest of the four Weeks before the time off (`restart-capped`), so it never holds more than the Athlete was doing.

These return-to-training numbers are our own conservative choice; the brief asks for a progressive return, and no single source sets them.

## Workout Templates

Every Workout comes from a Workout Template in `templates.ts`, a proven structure whose repeats, durations and targets the engine sets.
A hard session grows through its Phase, from the fewest repeats in the first Week to the most in the last; recovery and taper Weeks use the fewest.

| Template               | Structure                                                                           | Basis                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `easy-run`             | Steady endurance running                                                            | The easy volume of a polarised week (Seiler and Kjerland, 2006)                        |
| `long-run`             | Steady endurance running, grown towards the Goal Event                              | Daniels, _Running Formula_; Pfitzinger and Douglas, _Advanced Marathoning_             |
| `tempo-run`            | 15 min warm-up, 20 to 35 min tempo, 10 min cool-down                                | Pyramidal base work (Kenneally and others, 2018)                                       |
| `threshold-run`        | 3 to 5 x 6 to 8 min at threshold, 2 min jog                                         | Daniels' cruise intervals, at most 10% of the week's running                           |
| `vo2max-run`           | 4 to 6 x 3 min at VO2max, 3 min jog                                                 | Daniels' interval pace, at most 8% of the week's running                               |
| `race-pace-run`        | 2 to 3 x 10 to 15 min at tempo, for a half marathon or longer                       | Specific endurance in the last weeks (Pfitzinger and Douglas)                          |
| `endurance-ride`       | Steady endurance riding                                                             | The easy volume of a polarised week                                                    |
| `long-ride`            | Steady endurance riding, grown towards the Goal Event                               | Endurance for long events (Coggan and Allen, _Training and Racing with a Power Meter_) |
| `sweet-spot-ride`      | 2 to 3 x 12 to 20 min at 88 to 94% of threshold power, 5 min easy                   | Base work for time-limited riders (Coggan and Allen)                                   |
| `threshold-ride`       | 2 to 3 x 8 to 15 min at threshold, 5 min easy                                       | The brief's own example, 3 x 15 min; Coggan and Allen                                  |
| `vo2max-ride`          | 4 to 5 x 4 min at VO2max, 4 min easy                                                | Short intervals for shorter events (Stöggl and Sperlich, 2014)                         |
| `strength-endurance`   | 45 min: squat, Romanian deadlift, split squat, calf raise, plank, 3 sets of 6 to 12 | Heavy strength for running and cycling economy (Rønnestad and Mujika, 2014)            |
| `strength-maintenance` | 30 min of the same, 2 sets                                                          | Keeping strength through Peak and Taper (Rønnestad and Mujika, 2014)                   |

Every hard session starts with 15 minutes easy and ends with 10.
Training Load is hours times the share of the Threshold squared times 100, the scale Intervals.icu uses, so a planned Week compares with recorded ones.

### Targets from the Athlete's Zones

Each step has an intensity, from recovery to VO2max, with a band as a share of the Threshold in `intensity.ts`, close to Intervals.icu's default seven Zones.
The engine sets the band in the Athlete's own numbers: watts from the threshold power on a ride, a pace from the threshold pace on a run, and a heart rate from the threshold heart rate on both.
It names the Athlete's own Zone the band falls in, however many Zones they have.
A Sport without a Threshold gets Workouts by feel, with `no-threshold`.

## Explaining itself

Every Week, Phase and Workout carries reasons, and the plan carries its trade-offs, each a code from `plan.ts` and its numbers, such as `ramp-capped(ceiling=287 busiest=261)` or `restriction(interruption=foot restriction=no-running)`.
They are structured so that Stage 2 can word them for the Athlete and translate them, and so a test can check them; no prose is stored.

## Golden scenarios

The Synthetic Athletes' seasons, from [`domain/simulation`](../simulation/README.md), run through the engine on every change, in `golden/golden.spec.ts`.
`golden/scenarios.ts` turns each one into engine inputs: its body into Thresholds and Zones, a simulated month into its recent Training Load, and the Goal Events, Availability and Interruptions its roster entry describes.
`two-a-events` adds the two-event Athlete aiming at a marathon and a 200 km ride eleven days apart, both A, to keep that trade-off in view.

Each plan is rendered as text into `golden/plans/<scenario>.txt`, one Workout to a line, and compared with the committed file.
A change that alters any decision fails the spec until it is approved:

1. Run `pnpm --filter backend tests domain/engine -u`, which rewrites the plan files.
2. Read their diff: it shows each changed Workout, Week and reason, line by line.
3. Bump `ENGINE_VERSION` in `version.ts` and add the new version's fingerprint, which the failing fingerprint test prints, to `golden/fingerprints.json`.
4. Commit the plans, the version and the fingerprint together, so the reviewer approves the change in the diff.

The fingerprint test fails while the plans change and the version does not, so a changed decision can never ship under an old version.
CI never writes a plan file, so a missing or changed one fails there too.

## Tests

All of them are unit tests, with no database.

- `season.spec.ts`, `load.spec.ts`, `week.spec.ts`, `interruptions.spec.ts` and `targets.spec.ts` test each rule through `planSeason`.
- `properties.spec.ts` uses fast-check, with a fixed seed, on random inputs: no Workout inside an Interruption that stops training and only easy, allowed ones under a Restriction; no Week over the load limit; hard days apart; Workouts only on the Athlete's days, slots and hours; and the same plan for the same inputs in any order.
- `golden/golden.spec.ts` holds the golden scenarios and the version fingerprint.

## What it leaves out

- Adapting to what happened, such as Missed Workouts, which is Stage 3.
- Storing a Season Plan (#26), sending Workouts to the watch (#27), and any screen.
- Mobility sessions, which no Template covers yet, and recovery days from Availability, which the athletes context does not hold yet.
- Estimating a Goal Event's own Training Load: the Goal Event is a Workout without a template, and a Week's Training Load leaves it out.

## Layout

| File             | What it holds                                                           |
| ---------------- | ----------------------------------------------------------------------- |
| `index.ts`       | What callers use: `planSeason`, `renderPlan`, the types and the version |
| `inputs.ts`      | The engine's own input types                                            |
| `plan.ts`        | The Season Plan's types and the reason codes                            |
| `rules.ts`       | Every number the engine decides with                                    |
| `season.ts`      | Phases and Weeks, worked back from the Anchors                          |
| `calendar.ts`    | What each day allows, from Availability, Interruptions and Goal Events  |
| `week.ts`        | Filling one Week                                                        |
| `plan-season.ts` | The season Week by Week, with the training level and the load limit     |
| `templates.ts`   | The Workout Templates                                                   |
| `intensity.ts`   | Intensity bands and Training Load                                       |
| `targets.ts`     | Targets in the Athlete's own numbers and Zones                          |
| `render.ts`      | The plan as text                                                        |
| `golden/`        | The golden scenarios, their plans and the version fingerprint           |

## Sources

- Bompa and Haff, _Periodization: Theory and Methodology of Training_.
- Bosquet, Montpetit, Arvisais and Mujika (2007), "Effects of tapering on performance: a meta-analysis", _Medicine and Science in Sports and Exercise_.
- Coggan and Allen, _Training and Racing with a Power Meter_.
- Daniels, _Daniels' Running Formula_.
- Gabbett (2016), "The training-injury prevention paradox: should athletes be training smarter and harder?", _British Journal of Sports Medicine_.
- Kenneally, Casado and Santos-Concejero (2018), "The effect of periodization and training intensity distribution on middle- and long-distance running performance: a systematic review", _International Journal of Sports Physiology and Performance_.
- Mujika and Padilla (2003), "Scientific bases for precompetition tapering strategies", _Medicine and Science in Sports and Exercise_.
- Nielsen and others (2014), "Excessive progression in weekly running distance and risk of running-related injuries", _Journal of Orthopaedic and Sports Physical Therapy_.
- Pfitzinger and Douglas, _Advanced Marathoning_.
- Rønnestad and Mujika (2014), "Optimizing strength training for running and cycling endurance performance: a review", _Scandinavian Journal of Medicine and Science in Sports_.
- Seiler and Kjerland (2006), "Quantifying training intensity distribution in elite endurance athletes: is there evidence for an 'optimal' distribution?", _Scandinavian Journal of Medicine and Science in Sports_.
- Stöggl and Sperlich (2014), "Polarized training has greater impact on key endurance variables than threshold, high intensity, or high volume training", _Frontiers in Physiology_.

The sources set the shape: the split of easy and hard, the taper, the load limit, the place of strength.
The exact numbers in `rules.ts` are our choices within the ranges they give, and the golden scenarios test the software, not physiology, as section 15 of the brief says.
