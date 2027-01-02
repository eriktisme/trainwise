# Simulation

Made-up athletes with a realistic season of training, so every screen can be built and tested without anyone's real data, and a change to the Training Engine can be judged over whole seasons.

A Synthetic Athlete is an Athlete flagged as made up from the moment it is made, and never shown as a real one.
Each comes from the roster with a body, a weekly pattern of sessions and Goal Events, all invented, and the simulation turns those into Activities and the [Wellness](#wellness) of each morning.
Their Thresholds and Zones are made from the same body, so their profile reads like a connected Athlete's.

A season tests software and coaching decisions, not physiology, as section 15 of the [product brief](../../../PRODUCT.md) says.
So its numbers only need to move the right way by roughly the right amount, and they never show that a training rule works on a real body.

## Where to start

| To change                                                    | Start at                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| Who the Synthetic Athletes are                               | `roster.ts`                                                   |
| What a device records of a session or a race                 | `season.ts`                                                   |
| How sleep, resting heart rate and HRV follow training        | `wellness.ts`                                                 |
| What the local database starts with                          | `seed.ts`                                                     |
| How a season runs day by day, and what the athlete does      | `fast-forward/run.ts`                                         |
| What the season's report says                                | `fast-forward/report.ts`                                      |
| The coaching rules every fast-forwarded season is checked by | `fast-forward/checks.ts` and `fast-forward/insight-checks.ts` |

## What every change keeps

- **The same seed gives the same season, IDs included**, because every random draw comes from a source seeded by the seed and the athlete's key.
  Test: `is the same, ID for ID, for the same seed, and different for another`.
- **Wellness draws from a source of its own**, so a change to it never moves an Activity.
- **The roster stays like the engine's [golden scenarios](../engine/README.md#golden-scenarios).** `two-event`, `novice` and `time-crunched` have the same Availability there, and Goal Events as many days after the start.
  `rising` has no golden plan, so it holds the Goal Events screens need most: one 5 days after the start that seeds it, for race week, and one 12 weeks away.
- **Sessions and mornings fall on the day where the athlete lives**, by the roster's time zone, so matching and a plan's history read them as they would for a real Athlete.

## Wellness

Each morning has the night's sleep, the resting heart rate and the HRV, in the shape a Provider sends them, so Readiness can be built and tested without anyone's real data.
They move with the training before them, and in a seeded season with `two-event`'s two weeks off ill.

The tables in `wellness/` show each athlete's season week by week, and `wellness.spec.ts` fails when they move.

## Fast-forwarding a season

A developer can run a Synthetic Athlete's whole season through the Training Engine in seconds and read what TrainWise decided and why.
An engine change is then reviewed against a season in which the plan meets what the athlete did, not only a plan made on one day.

```bash
pnpm --filter backend sim:season two-event --seed 1 --weeks 24
```

It prints the report, then a scorecard of [the coaching rules](#checking-a-season).
`--weeks` is how long the season runs up to their first Goal Event, and it goes on to their last.
`--policy decline-all` answers every change no, though the first Season Plan is always approved, and `--starts-on` moves the first Monday.
`--policy approve-late` enters a race on the way and leaves each new Draft waiting four weeks before approving it.

- **A season makes the decisions production makes.** It runs the contexts' own use cases, with their ports kept in memory, so it needs no Docker.
  Test: `makes the same decisions as one kept in memory, for each Athlete it runs for`.
- **Only this folder and the tests reach past a context's `index.ts` to its use cases**, since `index.ts` binds them to Postgres and the real clock.
  `domain/db/schema.ts` reaches past it too, for the tables alone.
- **The athlete stays healthy.** Illness and anything else life does wait for scenarios to inject them, through `eventsOn`, which today can only keep them from training on a day or make its sessions longer.

Two things in the report are as they should be:

- A race Week is done above its plan, since a race's load counts in what was done, while a Goal Event's Workout carries no load.
- A healthy season mostly adapts through easier days and Missed Workouts.
  Nothing drafts the whole plan again unless something it plans from changes, so its later Weeks keep the load they were planned with.

### Checking a season

Every fast-forwarded season is checked against the coaching rules an athlete trusts TrainWise to keep, so an engine change that breaks one fails the season rather than waiting for someone to spot it in the report.
`RULES` in `fast-forward/checks.ts` says what each rule is and why it exists.
Under a rule that failed, the scorecard shows the Week, the day and the numbers that broke it, and `sim:season` exits with code 1.

- **The limits are written out in the checks rather than imported from the engine**, so a change to the engine's own number fails here instead of moving the check with it.
- **A new check needs a season made to break it**, in `fast-forward/checks.spec.ts`, so it is seen to fail.
- **Forecasts are reported, not judged**, since a season does not test physiology.

The unit tests check each Synthetic Athlete's season with one seed, while a Plan Version bug can show only in another season, after several approvals over weeks.
So the Seasons workflow, `.github/workflows/seasons.yml`, runs `sim:season` each night on `master` for every Synthetic Athlete, with seeds 1 to 10 under every policy, and names each season that broke a rule on the run's page.
It is not a pull request check.
Run the same seasons from the repository's root, with no Docker and no paid service:

```bash
.github/scripts/simulated-seasons.sh
```

## In the local environment

`pnpm env:start backend` gives the local database the whole roster, each with 24 weeks ending at the moment of the first start.
Later starts keep the seasons they have, so a season does not move under a screen being built; `pnpm env:reset backend` makes fresh ones.

Each Synthetic Athlete belongs to a User.
By default that is a made-up one, such as `user_synthetic_novice`, which nobody can sign in as.
To open one in the app, sign in with a test User of your Clerk development instance and name it in `backend/.env`:

```bash
SYNTHETIC_ATHLETE_USERS=two-event=user_2abc,novice=user_2def
```

A User holds at most one Synthetic Athlete.
One who already has a real Athlete, because they signed in before, stays real, and the start fails and says so: name another User, or reset.

- **No job acts for a Synthetic Athlete**, since `asRealAthlete` refuses one, so seeding does what they need from one, such as making their Season Plan, working out their Forecasts and closing their Weeks.
- **They do no training after the start that seeded them**, so a later Week with training planned is closed as not kept.
- **Every start brings them up to today**, and not only through the jobs' work above.
  Among other things it adds the mornings since the last one stored, and gives again each Goal Event that has passed, dated from today, with a new Season Plan built towards it.
  The mornings before never change, and a Goal Event still ahead never moves.
- **They begin a month into their first Season Plan.** It starts four Weeks before the Week they are seeded in, and they have mostly followed it since.
  So Forecasts count the plan as followed, and a [Strong Point and Limiter](../engine/README.md#strong-point-and-limiter) can be judged from the first start.
  In those Weeks the plan's Workouts replace the roster's own sessions, though the mornings still follow the roster's pattern.
  So a seeded `rising` no longer shows a Threshold that moved up: a test that needs one adds its hard sessions back, as `threshold-proposals.integration.spec.ts` does.
- **Seeding logs in as the Workers do**, so row-level security holds as it does for a request and a job.

A Maestro flow that needs a judged season gives a new test Athlete `two-event`'s with `seedTestSeason`, a Command only the local API accepts.
