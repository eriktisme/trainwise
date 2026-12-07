# Athletes

Who TrainWise coaches: it turns the identity a person signs in with into their Athlete, and keeps what TrainWise knows about them.

A User, the Clerk identity, has exactly one Athlete, and everything else a person owns belongs to that Athlete.
The Athlete is made on the User's first signed-in request, with an empty Athlete Profile, so no request ever arrives for a User without one and the app needs no separate sign-up call.
Later slices fill the Athlete Profile with Thresholds, Zones and what TrainWise learns about the Athlete's training.

- **Making the Athlete.** `signIn` adds the Athlete with `ON CONFLICT DO NOTHING` on the unique User, then reads it if it was already there.
  When two first requests arrive together, Postgres makes the second wait for the first and then add nothing, so a User never gets two Athletes.
- **Synthetic Athletes.** `addSyntheticAthlete` makes the User's Athlete a [Synthetic Athlete](../../simulation/README.md), flagged as made up, or finds the one already made.
  The flag is set when the Athlete is made and never changes, since no role may update the table, and a User whose Athlete is real is refused, so a person's own training is never flagged or mixed with made-up data.
- **Its ID.** The API makes the Athlete's UUIDv7, since no request from the app makes an Athlete; records the app makes still get their IDs on the phone.
- **Tables.** `athletes.athletes`, `athletes.athlete_profiles`, `athletes.availabilities` and `athletes.interruptions`, in the context's own `athletes` schema.
  `athletes.athletes` is the one table a row is also found by its User, as [row-level security](../../../README.md#row-level-security) explains.
- **Entry points.** `index.ts` exports `signIn`, which scopes a request's transaction to its Athlete, `addSyntheticAthlete`, `currentAthlete`, which reads that Athlete, and `asRealAthlete`, which lets a background job act for one real Athlete as a request from them would, and never for a Synthetic Athlete.
  For [Availability and Interruptions](#availability-and-interruptions) it exports the use cases `setAvailability`, `addInterruption`, `changeInterruption` and `endInterruption`, the reads `availabilityOf` and `interruptionsOf`, and `athletesCommands`, their handlers as the four Commands of the same names, which the API's registry runs.

## Availability and Interruptions

A plan has to fit the Athlete's life, so the Training Engine needs to know when they can usually train and when they cannot.
Availability says how much and when an Athlete can usually train: hours a week, preferred days with the times of day that suit them, the days with room for two sessions, and whether they can get to a gym.
An Interruption is a dated period that limits training below that, such as a holiday or an injury.
The app calls it time off; the code says Interruption, as [`GLOSSARY.md`](../../../../GLOSSARY.md) does.

The app sends each change as a Command, as the [`sync` context](../sync/README.md) describes, with the payloads [`@repo/contracts`](../../../../packages/contracts/README.md) gives.
Each use case answers `accepted`, or `refused` with a reason from a closed list, and its Command handler adds a sentence for the Athlete that names the broken rule.
Nothing here rebuilds a plan; the Training Engine reads these when it plans.

### The rules

- **Availability is set as a whole.** `setAvailability` replaces it, so the phone sends everything the Athlete sees on the screen.
  It is refused without a preferred day, with a day or time listed twice, with a preferred day that has no time of day, or with a double day that is not a preferred day.
  Hours come in half-hour steps, from half an hour to 40.
  Recovery days, which `PRODUCT.md` lists under recurring availability, are left for a later change.
- **Interruptions may overlap.** A holiday can fall during an injury, and each keeps its own restriction; the Training Engine follows the strictest one on any day.
  Refusing the overlap would make the Athlete cut one Interruption in two to describe what happened.
- **Restrictions are a closed list**, so the Training Engine can honour every one: `no-training`, `no-running`, `easy-only` and `easy-cycling-only`.
  Only an illness, injury or surgery may carry one, and it may carry none; no Goal Event or Target overrides it.
- **Only an illness, injury or surgery may run until cleared.** It has no last day until the Athlete ends it, however much time passes; a holiday or travel always has dates.
- **Ending is not removing.** `endInterruption` gives an Interruption its last day and keeps it, so the Training Engine and the Coach still see that training was limited then.
  An end may be in the past, since an Athlete often says they were cleared after the fact, but never before the start.
  Ending only shortens: a later last day is a change, which `changeInterruption` makes.
  Nothing removes an Interruption yet; one added by mistake is changed.
- **Dates are calendar days** in the Athlete's own time zone, as the phone sends them, and are never compared with today on the server, which knows neither the Athlete's time zone nor how long a command waited on an offline phone.

### Commands arriving twice

Each use case is idempotent on its own, before the command ledger in `sync` sees it.
An Interruption's ID is made on the phone, so a repeated add finds it already there and adds nothing, even after the Interruption was changed.
An ID another Athlete's Interruption holds is refused as `already exists`, the reason the `sync` context gives any record whose ID is taken.
A repeated set, change or end asks for what is already stored and writes nothing.
An older command arriving after a newer one, such as a change that is retried once a later change has landed, would undo the later one; the ledger in `sync` stops that, since it never runs a Command ID twice.
One phone's Commands keep the order the Athlete made them in, since the phone sends them in that order and the API stops at the first that fails.
Two phones are not ordered against each other: whichever phone's change arrives last wins, such as an Availability set on a tablet replacing one set earlier on a phone.

### Health data

An illness, injury or surgery is health data, so an Interruption keeps only its type, its dates and its restriction, never notes in the Athlete's own words.
Neither table is granted to `trainwise_jobs`, so no query across athletes can read them, until a later change needs it and adds a policy that leaves Synthetic Athletes out.
A refusal names its reason and nothing of the Interruption, and an error reaches the logs and Sentry only by its class and code, as [Errors and Sentry](../../../README.md#errors-and-sentry) explains, so neither carries an Interruption's details.
A failed Command is reported by its name, such as `addInterruption`, and the `sync` ledger keeps each Command's answer, never its payload.
