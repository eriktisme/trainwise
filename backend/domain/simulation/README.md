# Simulation

Made-up athletes with a realistic season of training, so every screen can be built and tested without anyone's real data.

A Synthetic Athlete is an Athlete flagged as made up from the moment it is made, and never shown as a real one.
Each comes from the roster with a body (a threshold pace, power and heart rate, a maximum and resting heart rate, a usual HRV and night's sleep) and a weekly pattern of sessions, and `simulateSeason` turns that into a season of Activities and the Wellness of each morning.
`syntheticThresholds` turns the body into the Thresholds and Zones of their Athlete Profile, with Intervals.icu's default seven Zones, so their profile reads like a connected Athlete's.
It is the first part of the simulation laboratory the [product brief](../../../PRODUCT.md) describes in section 15; fast-forwarding seasons against the Training Engine comes later.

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

`simulateSeason` makes the Activities of a number of whole weeks, Monday to Sunday, ending at a given moment; none starts at or after it.
The same seed, end and number of weeks give the same Activities, IDs included, because every random draw comes from a source seeded by the seed and the athlete's key.
Each Activity's ID is a UUIDv7 whose time is when it started.

What a device would record follows from the body: pace and power rise with a session's intensity, heart rate with it, and Training Load is hours times intensity squared times 100.
That tests software and coaching decisions, not physiology, as the brief says.

An athlete with a `gain` gets faster and stronger week by week, by that share by the season's end, while their Thresholds stay as set from the body they started with.
So `rising`'s recent Activities show Thresholds past their own, and TrainWise [proposes the new ones](../engine/README.md#spotting-a-moved-threshold).

## Wellness

Each morning of the season, from its first Monday until `endsOn`, has the night's sleep, the resting heart rate and the HRV as RMSSD, in the shape a Provider sends them, so Readiness can be built and tested without anyone's real data.
A morning belongs to the day it is, in UTC, and the season's last one is in once it is 7:00 UTC.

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
Their Wellness is written with the Activities under the Provider `synthetic` and the roster key as the account, so it is never taken for Intervals.icu's.
Each later start adds the mornings since the last one stored, up to that start's, simulated again from their stored Activities, so the app always has this morning's and the days before never change; a Synthetic Athlete seeded before Wellness existed gets none until `pnpm env:reset backend`.
Each User holds at most one Synthetic Athlete, and a pair that is not `key=user_id` is refused.

`seedSyntheticAthletes` writes through the athletes, training and wellness contexts' entry points, logged in as the Workers are, so row-level security holds as it does for a request and a job.
It writes Thresholds through the jobs Worker's login as `trainwise_mirror`, the one role that may, on every start, so a Synthetic Athlete seeded before Thresholds existed gets them too.
On every start it also works out each Goal Event's [Forecast](../contexts/planning/README.md#forecasts), today and on the same weekday of each of the 23 weeks before, since no job does for a Synthetic Athlete, so a screen has a season of history to draw.

On every start, a Synthetic Athlete gets each Goal Event of their roster entry that has none of its name on or after the start's day, with its Priority and minimum and stretch Targets, through the planning context's own `addGoalEvent` Command, and then a new approved Season Plan built towards them.
So a fresh database gets them all, one seeded before they existed gets them too, and a Goal Event that has passed comes back on its own, such as `rising`'s 10 km, so there is always a race within the week; a Goal Event still ahead never moves.
Each is dated from the start's day, in UTC, or from today when a spec seeds a season that ended earlier, so one is always ahead.
Its ID comes from the User, the roster entry, its name and its date, never from the day seeding runs, so seeding again never adds a second copy.

Each Synthetic Athlete also gets the Availability its roster entry gives, the same as its golden scenario's, and an approved Season Plan starting on the day, in UTC, of the start that seeds it, through the planning context's own Commands, unless they already have one and a Goal Event ahead.
That Season Plan is built towards their Goal Events, as a real Athlete's is.
The jobs Worker never drafts for a Synthetic Athlete, since it acts for an Athlete only through `asRealAthlete`, so seeding is how their Season Plan is made; `pnpm env:reset backend` makes a fresh one.
