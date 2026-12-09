# Simulation

Made-up athletes with a realistic season of training, so every screen can be built and tested without anyone's real data.

A Synthetic Athlete is an Athlete flagged as made up from the moment it is made, and never shown as a real one.
Each comes from the roster with a body (a threshold pace, power and heart rate, and a maximum and resting heart rate) and a weekly pattern of sessions, and `simulateSeason` turns that into a season of Activities.
`syntheticThresholds` turns the body into the Thresholds and Zones of their Athlete Profile, with Intervals.icu's default seven Zones, so their profile reads like a connected Athlete's.
It is the first part of the simulation laboratory the [product brief](../../../PRODUCT.md) describes in section 15; fast-forwarding seasons against the Training Engine comes later.

## The roster

| Key             | Who they are                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `two-event`     | An early-summer 10 km race (A) and a late-summer 180 km sportive (B) about 10 weeks apart, on 6 to 9 hours a week, gym once, two weeks off ill |
| `novice`        | A first half marathon on 3 to 4 hours a week, running easy days too hard                                                                       |
| `time-crunched` | Free time that changes every week, from 3 to 9 hours, missing about 1 in 4 sessions                                                            |
| `rising`        | A runner and rider getting 8% faster and stronger over the season, with a threshold run and a hard ride each week                              |

Their numbers are invented.
The Goal Events are only the shape of their training for now: none is stored for them yet.

## A season

`simulateSeason` makes the Activities of a number of whole weeks, Monday to Sunday, ending at a given moment; none starts at or after it.
The same seed, end and number of weeks give the same Activities, IDs included, because every random draw comes from a source seeded by the seed and the athlete's key.
Each Activity's ID is a UUIDv7 whose time is when it started.

What a device would record follows from the body: pace and power rise with a session's intensity, heart rate with it, and Training Load is hours times intensity squared times 100.
That tests software and coaching decisions, not physiology, as the brief says.

An athlete with a `gain` gets faster and stronger week by week, by that share by the season's end, while their Thresholds stay as set from the body they started with.
So `rising`'s recent Activities show Thresholds past their own, and TrainWise [proposes the new ones](../engine/README.md#spotting-a-moved-threshold).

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
Each User holds at most one Synthetic Athlete, and a pair that is not `key=user_id` is refused.

`seedSyntheticAthletes` writes through the athletes and training contexts' entry points, logged in as the Workers are, so row-level security holds as it does for a request and a job.
It writes Thresholds through the jobs Worker's login as `trainwise_mirror`, the one role that may, on every start, so a Synthetic Athlete seeded before Thresholds existed gets them too.

Each Synthetic Athlete also gets the Availability its roster entry gives, the same as its golden scenario's, and an approved Season Plan starting on the day, in UTC, of the start that seeds it, through the planning context's own Commands, unless they already have one.
The jobs Worker never drafts for a Synthetic Athlete, since it acts for an Athlete only through `asRealAthlete`, so seeding is how their Season Plan is made; `pnpm env:reset backend` makes a fresh one.
Their Goal Events are not stored yet, so their Season Plan is the engine's 12 Weeks of Base.
