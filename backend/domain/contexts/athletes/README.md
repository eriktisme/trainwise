# Athletes

Who TrainWise coaches: it turns the identity a person signs in with into their Athlete, and keeps what TrainWise knows about them.

A User, the Clerk identity, has exactly one Athlete, and everything else a person owns belongs to that Athlete.
TrainWise serves individual people, so there are no organizations.
The Athlete is made on the User's first signed-in request, with an empty Athlete Profile, so no request ever arrives for a User without one and the app needs no separate sign-up call.
The Athlete Profile holds the Athlete's Thresholds and Zones, as [Thresholds and Zones](#thresholds-and-zones) describes; later slices add what TrainWise learns about their training.

- **Making the Athlete.** `signIn` adds the Athlete with `ON CONFLICT DO NOTHING` on the unique User, then reads it if it was already there.
  It throws `AccountErased` instead for a User in `athletes.erased_users`, erased within the last day, so a session still valid makes them no new Athlete; the API answers it with 401.
  When two first requests arrive together, Postgres makes the second wait for the first and then add nothing, so a User never gets two Athletes.
- **Synthetic Athletes.** `addSyntheticAthlete` makes the User's Athlete a [Synthetic Athlete](../../simulation/README.md), flagged as made up, or finds the one already made.
  The flag is set when the Athlete is made and never changes, since no role may update the table, and a User whose Athlete is real is refused, so a person's own training is never flagged or mixed with made-up data.
- **Its ID.** The API makes the Athlete's UUIDv7, since no request from the app makes an Athlete; records the app makes still get their IDs on the phone.
- **Time zone.** `keepTimeZone` stores the IANA zone the phone sends with each Update, and `timeZoneOf` reads it, as [Time zone](#time-zone) describes.
- **Consents.** `answerConsent` keeps what the Athlete agreed to, `agreedToHealthData` and `agreedToCoach` are the checks every import and every call to Claude go through, and `trackedUserOf` the one every server-side PostHog event goes through, as [Consents](#consents) describes.
- **Export Tokens.** `makeExportToken`, `renewExportToken`, `deleteExportToken`, `exportTokenOf` and `athleteOfExportToken` keep and check the Athlete's [Export Token](#export-tokens).
- **Tables.** `athletes.athletes`, `athletes.athlete_profiles`, `athletes.sport_thresholds`, `athletes.threshold_history`, `athletes.availabilities`, `athletes.chosen_sports`, `athletes.interruptions` and `athletes.export_tokens`, in the context's own `athletes` schema.
  `athletes.athletes` is the one table a row is also found by its User, as [row-level security](../../../README.md#row-level-security) explains.
- **Erasing.** `athletesEraser` deletes every row of these tables for an Athlete whose account is erased, the Athlete last, as [erasing an account](../../erasure/README.md) describes; `athleteOfUser` finds a User's Athlete without making one, for the retry of an erasure whose rows are already gone.
  `rememberErased` adds the erasing transaction's User to `athletes.erased_users`, and `forgetErased` deletes the rows older than a day.
- **Entry points.** `index.ts` exports `signIn`, which scopes a request's transaction to its Athlete, `addSyntheticAthlete`, `currentAthlete`, which reads that Athlete, `asRealAthlete`, which lets a background job act for one real Athlete as a request from them would, and never for a Synthetic Athlete, `thresholdsOf`, `thresholdHistoryOf` and `mirrorThresholds`.
  For [Chosen Sports](#chosen-sports) it exports the use case `chooseSports`, the read `chosenSportsOf`, and the Command of the same name in `athletesCommands`.
  For [Availability and Interruptions](#availability-and-interruptions) it exports the use cases `setAvailability`, `addInterruption`, `changeInterruption`, `endInterruption`, `removeInterruption` and `takeDayOutOfInterruption`, with `withoutDay`, the rule it takes a day out by, the reads `availabilityOf` and `interruptionsOf`, and `athletesCommands`, their handlers as the five Commands of the same names, which the API's registry runs.

## Availability and Interruptions

A plan has to fit the Athlete's life, so the Training Engine needs to know when they can usually train and when they cannot.
Availability says how much and when an Athlete can usually train: hours a week, preferred days with the times of day that suit them, the days with room for two sessions, and whether they can get to a gym.
An Interruption is a dated period that limits training below that, such as a holiday, a busy week at work or an injury.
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
- **Types are a closed list too**: `holiday`, `travel`, `busy`, `gear`, `illness`, `injury` and `surgery`.
  A busy period is time that work, family or the rest of life takes; like a holiday or travel, it has dates and never a restriction.
  Gear is gear out of use, such as a bike in for repair; it has dates and never a restriction either.
- **Time off that is not medical may name Sports Still Possible**, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names them: `running`, `cycling` or both, such as running while travelling or while the bike is in for repair.
  None, the default, means no training, as before; the Training Engine plans only those Sports on its days, as its [README](../../engine/README.md#interruptions-and-restrictions) describes.
  They are kept once each, in that order, so the same choice never counts as a change; a change that leaves them out keeps the stored ones, as phones older than them send none.
  An illness, injury or surgery says what is allowed through its Restriction instead, so it is refused one, and the check `interruptions_still_possible_not_medical` refuses it too.
  The Update sends them, and gear time off at all, only to a phone that asks with `stillPossible=1`, since an older phone would refuse the whole page for a type it does not know; it still gets the plan they shaped.
- **Only a busy period may ease back in afterwards.** The Athlete chooses it, off by default, and the Training Engine then keeps the first days back easy, as it always does after an illness, injury or surgery, or a holiday or travel of 3 days or more.
  A change that leaves the choice out keeps the stored one, and the check `interruptions_ease_back_busy` refuses it on any other type.
- **Only an illness, injury or surgery may run until cleared.** It has no last day until the Athlete ends it, however much time passes; a holiday, travel or a busy period always has dates.
- **Ending is not removing.** `endInterruption` gives an Interruption its last day and keeps it, so the Training Engine and the Coach still see that training was limited then.
  An end may be in the past, since an Athlete often says they were cleared after the fact, but never before the start.
  Ending only shortens: a later last day is a change, which `changeInterruption` makes.
- **Removing is for a mistake.** `removeInterruption` deletes the row, so time off added by error leaves no trace, health data included.
  It deletes rather than keeps a tombstone because the Update sends every Interruption whole, so a phone drops one that stops arriving, and a repeat of the add that made it is answered from the `sync` ledger rather than run again.
  Removing what the Athlete holds about themselves altogether is erasure, which comes later.
- **Training on a day of it after all.** `takeDayOutOfInterruption` takes one day out, as approving a [Proposal](../planning/README.md#workout-options) the Coach drafted does once the Athlete said they can train then: the first or last day shortens it, a day in its middle splits it in two, the later part with an ID the Proposal gives, and its only day removes it.
  Each part keeps the type, Restriction and choice to ease back in, so the days still off stay as they were; one removed, or no longer covering the day, has nothing to take out.
- **Dates are calendar days** in the Athlete's own time zone, as the phone sends them, and are never compared with today on the server, which may not know the Athlete's [time zone](#time-zone) and never knows how long a command waited on an offline phone.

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

## Chosen Sports

A plan should train what the Athlete wants to train, not only what they trained before, so they choose their Sports, as [`GLOSSARY.md`](../../../../GLOSSARY.md) defines Chosen Sports.
Setup asks for them, pre-filled from what the Athlete trained lately, and the app sends them with `chooseSports`, a Command like `setAvailability`.

- **From a closed list**: running, cycling, strength and mobility.
  Mobility is off until the Athlete ticks it, and setup never pre-fills it, so an Athlete who does not want it sees nothing new.
- **At least one of running and cycling**, since strength and mobility are planned around the runs and rides; a choice without either is refused as `no endurance sport`, and one naming a Sport twice as `sport listed twice`.
- **Set as a whole**, and stored in one order, running, cycling, strength, mobility, so the same choice made in any order writes nothing the second time.
- **Strength and the gym are two things.** Choosing strength says the Athlete wants it; the gym in their Availability says what equipment they have, as the [Training Engine](../../engine/README.md#which-sports) describes.
- **A Strength Focus goes with them**, lower body or full body, as [`GLOSSARY.md`](../../../../GLOSSARY.md) defines it, sent in the same `chooseSports` as `strengthFocus`, and lower body until the Athlete chooses.
  An app from before it sends none, and then the focus stays as it was, so an older phone choosing its Sports never resets it.
  The plan's input carries it only when full body, so an input with no choice is stored as every Version before engine 1.22.0 stored it, and the Training Engine builds every strength Workout for it, as [Full-body strength](../../engine/README.md#full-body-strength) describes.
- **Nothing is refused for a Goal Event.** A Goal Event in a Sport left out brings that Sport back for the plan, which says so, so the order Commands arrive in never matters.
- **Until the Athlete chooses** there is no row, `chosenSportsOf` answers undefined, the Update carries null, and the Training Engine works their Sports out from their Goal Events and recent Activities, as it did before.
  The app asks an Athlete without a choice once, so this lasts only until their next setup screen.
- **Stored** in `athletes.chosen_sports`, one row per Athlete, the Strength Focus in its `strength_focus` column; the API may read, add and change its own Athlete's, and no other role reads it but the erasure, which deletes it with the rest.

## Coach Settings

The Athlete decides how the Coach reaches them and what it does unasked, as [`GLOSSARY.md`](../../../../GLOSSARY.md) defines Coach Settings and section 5.3 of the [product brief](../../../../PRODUCT.md) asks.
The app sends only those the Athlete changed with `setCoachSettings`, and every Update carries them back whole, so a second phone follows.

- **What they hold.** Whether Proposals, questions after an Activity, Check-ins, Insights, the Weekly Review, Workout Reviews and a daily reminder notify, the reminder's time, quiet hours from one time to another, and two things the Coach may do alone: look at Activities and prepare Proposals.
  Times are `HH:MM` on the phone's own clock, since the phone schedules and holds its own Notifications; the table checks their shape, as the contract does.
  The Check-ins switch came later, so its column defaults to on, as every Athlete's Check-ins notified before it existed; it changes only the Notification, never whether a Check-in is asked.
  The Insights switch came later too, so its column defaults to on; it changes only the Notification, never whether an Insight is noticed or shown.
  The Weekly Review's switch defaults to on as well; it changes only Monday morning's Notification, never whether the Update carries the [Weekly Review](../planning/README.md#weekly-review).
  The Workout Reviews switch defaults to on too; it changes only the Notification, never whether the Coach writes a [Workout Review](../coaching/README.md#workout-reviews), which looking at Activities decides.
- **Defaults.** Until the Athlete changes one there is no row, the Update carries null, and both sides use `DEFAULT_COACH_SETTINGS` from the contracts: everything TrainWise did before, quiet hours from 22:00 to 07:00, and no reminder.
- **What the backend follows.** `coachSettingsOf` answers them, or the defaults, and `proposalsOffAtOf` when preparing Proposals was turned off; both read the row `FOR SHARE`, so a change waits for what the Coach does under the settings it read.
  With looking at Activities off, [matching](../training/README.md#activity-questions) asks no new question; with preparing Proposals off, new evidence brings no Proposal for [Missed Workouts](../planning/README.md#missed-workouts) or a [Threshold](../planning/README.md#threshold-proposals), and the Coach prepares none [on its own](../coaching/README.md#when-the-coach-acts-on-its-own), while one already offered stays.
  Turning it back on records an `answer missed workouts` message in the same transaction, so the Missed Workouts left meanwhile are answered.
  Matching and measuring always run, since the plan and the app's Progress tab read them, and whatever the Athlete asks for, such as reporting pain or changing a Workout, always works.
- **Merged per field.** The row is locked, and only the fields the Command names and that differ are written, so two phones that changed different ones offline both keep theirs, and the same change sent again writes nothing; nothing in them can be refused beyond the contract's shape.
- **Jobs read them as the Athlete**, through `asRealAthlete`, so `trainwise_jobs` has no grant on the table.

## Time zone

A Workout the Athlete did not do is marked missed early on their own next morning, and the Workouts on their Intervals.icu calendar follow their own days, so TrainWise keeps the Athlete's time zone.

- **Where it comes from.** The phone names its IANA zone, such as `Europe/Amsterdam`, in the `Time-Zone` header of every request, and `GET /v1/updates` keeps it, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.
  So the zone follows the phone, after travelling too, with its next Update.
- **Checked first.** A zone the Worker's `Intl` does not know, or an offset such as `+02:00`, which is not a place, is refused and the last good zone stays; the API logs `time zone refused`, never the zone.
  The Update is answered as usual either way, so a phone with an odd zone still gets its data.
- **Spelled one way.** It is stored as the Worker's `Intl` spells it, so `europe/amsterdam` and `Europe/Amsterdam` are the same zone, and only written when it changed, so an Update from a phone that stayed put changes no row.
- **One zone per Athlete.** Two phones in different zones, such as one left at home while travelling, each write theirs with their Updates, so the stored zone follows whichever phone asked last.
- **When it changes**, the same transaction records a `deliver workouts` and a `match activities` message, so the seven days on the watch and the Missed Workouts follow the new days at once rather than at the next approval or nightly run; a Synthetic Athlete gets neither.
- **Until a phone sends one** it is null, and matching and sending to Intervals.icu fall back to the guess they made before, a day ended everywhere on Earth.
- **Stored** in `athletes.athlete_profiles.time_zone`.
  The API may update that one column, for its own Athlete, and `trainwise_jobs` may read it, with the Athlete's ID, for every real Athlete, so the hourly run can ask for matching where a day reached 04:00, as [`training`](../training/README.md#matching-activities-to-workouts) describes.
  It goes with the Profile when the account is erased.

## Consents

Before TrainWise reads an Athlete's training and health data, sends anything to Anthropic for the Coach, or tells PostHog how they use the app, the Athlete says yes to it, and TrainWise can show when and to which words.
The app asks, as [`mobile/README.md`](../../../../mobile/README.md#setup-and-connections) describes, and sends each answer as `answerConsent`, a Command like any other change.

- **Three consents.** `health data`, TrainWise using their activities, sleep, resting heart rate, HRV, pain, illness, injuries, Check-in answers and how each workout felt; `coach`, the Coach sending what it needs to Anthropic; and `app use`, TrainWise learning how they use the app through PostHog.
- **When and to which words.** Each answer is kept with when the Athlete gave it, the Command's time on the phone, never later than the server's, and the version of the words they saw, `CONSENT_WORDING` in [`@repo/contracts`](../../../../packages/contracts/README.md), so a later change of words can ask again.
  Neither is shown to the Athlete.
  The same answer to the same words again keeps when it was first given, so a Command sent twice changes nothing.
- **Health data is withdrawn only by deleting the account**, which erases what it allowed, so taking it back is refused as `withdrawn by deleting the account`.
  Without it, nothing is imported or read: connecting Intervals.icu starts no Import, an Import already running stops at its next page, every job that asks Intervals.icu or reads Hevy finds no Connection, so the nightly run and each webhook fetch nothing, and `recordWellness`, the Apple Health summaries, is refused for now, so the same summaries are taken once the Athlete agrees.
  Sending Workouts to the watch and to Hevy goes on, since it reads nothing.
  An Athlete who connected before agreeing gets the Activities they did lately from the nightly catch-up once they agree, not a whole Import.
- **The Coach** may be turned on and off again any time.
  Without it nothing calls Claude, as [the `coaching` context](../coaching/README.md#coach-consent) describes.
- **No answer means no**, for all three.
- **Stored** on `athletes.athlete_profiles`: `health_data_agreed_at` and `health_data_wording`, `coach_agreed`, `coach_answered_at` and `coach_wording`, and for app use `tracking_choice`, `granted` or `denied`, with `tracking_answered_at` and `tracking_wording`.
  The API may update those columns, for its own Athlete, and the Update carries all three answers whole on every page, as `consents`.
  They go with the Profile when the account is erased.

### Tracking choice

An Athlete who did not allow TrainWise to learn how they use the app expects nothing about them to reach PostHog, from the app or from the server.

- **The check.** `trackedUserOf` is the one check before the server sends PostHog anything about an Athlete: it answers the Clerk user ID the app's events are tied to, or undefined when nothing may be sent.
  Only the Athlete's own Allow allows it; no answer counts as no, and a Synthetic Athlete never allows it, through both its query and row-level security.
  The one event the server sends, `week_closed`, takes its user ID from this check, as [PostHog](../../../README.md#posthog) describes, and so does each that comes.
- **Not the iPhone's setting.** Builds before `answerConsent` sent the iPhone's tracking setting as `setTrackingChoice`, which is not consent, so the migration that added the answers cleared every choice they stored, and the API still accepts the Command, for their outboxes, and keeps nothing from it.
  `trackedUserOf` also asks for `tracking_answered_at`, so a choice an old Worker wrote while the new one was deploying never counts.
- **Read across athletes.** `trainwise_jobs` may read `tracking_choice` and `tracking_answered_at` for every real Athlete.

## Thresholds and Zones

Every Workout will be set in Zones, so the Athlete must be able to trust that TrainWise's Thresholds and Zones are the ones they set themselves.
They are the threshold pace, the threshold power and the threshold and maximum heart rates for running and cycling, the resting heart rate, and the Zones of each, as pace, power and heart rate.
The Athlete's weight is mirrored with them, under the same rule, since a ride's [Forecast](../planning/README.md#forecasts) carries it up the course's climbs.

**The rule: TrainWise never changes a Threshold or a Zone itself. It only mirrors what Intervals.icu holds.**
An Athlete changes one by changing it in Intervals.icu, and the next Sync copies it, as [`providers`](../providers/README.md#thresholds-and-zones) describes.
When recent training shows a Threshold has likely moved, [`planning`](../planning/README.md#threshold-proposals) proposes the new value, and approving it tells the Athlete to change it in Intervals.icu, which the next Sync copies; nothing else writes them.

The database holds TrainWise to it.
Only `trainwise_mirror` may write `athletes.sport_thresholds`, `athletes.threshold_history` and the Profile's `resting_heart_rate`, `weight_kilograms` and `thresholds_mirrored_at`, and only the jobs Worker's login may take that role, so no request can change a Threshold whatever its code does.
The API's role reads them, for the [Update](../../../../packages/contracts/README.md#updates), and `domain/db/roles.integration.spec.ts` fails if it is ever granted more.

- **Whole, every time.** `mirrorThresholds` replaces everything at once with what Intervals.icu said, and drops a Sport it no longer has, so TrainWise never holds a mix of old and new.
- **Exactly as Intervals.icu keeps them.** The threshold pace is in metres per second, and a Zone is the top of its band: percent of the threshold pace or power, or beats per minute for heart rate.
  The top Zone has no ceiling, which is null, where Intervals.icu writes 999.
  There are as many Zones as the Athlete set there, seven by Intervals.icu's defaults, rather than a fixed five.
- **One row per Sport.** `athletes.sport_thresholds` holds a row each for running and cycling, with the Zones of each kind as a whole list, since a Zone means nothing apart from its neighbours.
  The resting heart rate and the weight, in kilograms to 100 g, belong to the Athlete rather than a Sport, so they are on `athletes.athlete_profiles`, with `thresholds_mirrored_at`, which is null until the first copy arrives.
  The weight stays out of the Update, since no screen shows it; a ride's Forecast names it among what it rests on.
- **Synthetic Athletes** get Thresholds made from their body, with Intervals.icu's default Zones, as [the simulation](../../simulation/README.md) describes.

### Threshold history

An Athlete wants to see months of work paying off, so TrainWise keeps how each Threshold moved, not only where it stands.

- **What a change is.** One Threshold of a Sport taking a new value: its `measure`, `pace` in metres per second, `power` in watts or `heart rate` in beats per minute, the value, and `set_at`, when it took it.
  Zones, the maximum heart rate, the resting heart rate and the weight are left out, since none of them is a sign of getting fitter.
- **Written only by the mirror.** `mirrorThresholds` adds a change, in the same transaction and as `trainwise_mirror`, for each value that differs from the latest change of its Sport and measure, so the rule above holds for the history too.
  A value Intervals.icu no longer holds adds nothing, so the history keeps the last value it had.
  Each mirroring first takes a lock on the Athlete, so two Syncs at once, such as a webhook's and the nightly one, never both add the same change.
- **When.** A change is dated by Intervals.icu's `updated` for the Sport, when that is later than the change before it, and otherwise by the mirroring, since `updated` moves for a change to any of the Sport's settings, and a Sync may come after a change the history already saw.
- **Only ever added to.** `athletes.threshold_history` has no update or delete grant but the erasure's, and its key, the Athlete, Sport, measure and `set_at`, keeps one value per moment.
- **The past before it.** Its migration filled it from the Thresholds each [Season Plan Version](../planning/README.md#season-plans) and each weekly [Forecast](../planning/README.md#forecasts) was worked out from, as their stored `engine_input` holds them, each seen when it was drafted or worked out, and from those held then: a value is dated by the day Intervals.icu said it was set when that falls since it was last seen otherwise, and else by when it was first seen.
  So the past reaches back only as far as the Athlete's plans and Forecasts do; Intervals.icu's Activities carry the Threshold each was analysed with, which would reach further, but that they are the settings in force then is not stated in its documentation, so they are not read.
- **In the Update.** `thresholdHistoryOf` answers the newest `MOST_THRESHOLD_CHANGES`, 200, oldest first, and the API sends them on an Update's last page as `thresholdHistory`, as [`@repo/contracts`](../../../../packages/contracts/README.md#updates) describes.

## Export Tokens

An Athlete may let a script of their own fetch their [Export](../../../../GLOSSARY.md) without signing in, so the owner's Monday season log reads real numbers rather than screenshots, and any Athlete can keep their own log.
The token is the one credential TrainWise makes itself, so it is built to be worth little when it leaks.

- **One per Athlete.** `athletes.export_tokens` holds at most one row, keyed by the Athlete; `makeExportToken` deletes the last before adding the new one, so making a token replaces it.
- **Only a fingerprint.** The row keeps the SHA-256 of the token, never the token, which `makeExportToken` answers once; with 256 random bits in it, a fingerprint cannot be turned back or guessed.
- **It names its User.** A token reads `tw_export.<User>.<secret>`, each part base64url, so the API checks it as that User, under the same row-level security as a session: `athleteOfExportToken` reads only that User's Athlete's row, and a token naming another User finds only theirs, which its secret never matches.
  Searching every Athlete's fingerprints instead would need a role that reads across Athletes, which the API never takes.
  The User's Clerk ID is in the token in plain sight; it is an identifier, not a secret, and only its owner holds the token.
- **90 days.** `expires_at` is 90 days, `EXPORT_TOKEN_DAYS`, from when it was made, and `renewExportToken` moves it 90 days from now; a token past it opens nothing.
- **Last used.** `noteExportTokenUsed` sets `last_used_at` once an Export the token opened has been answered, in that Export's own transaction and only for the fingerprint that opened it, so the Athlete sees a use they do not recognise; a session's Export never sets it.
  `expires_at` and `last_used_at` are the only columns the API may update.
- **Never makes an Athlete.** Checking a token reads the User's Athlete without `signIn`, so a token for a User with no Athlete, or one erased, opens nothing.
- **Erased with the account**, in `athletesEraser`, before the Athlete.
- **What it opens** is the API's to decide, as [the backend](../../../README.md#export-tokens) describes.
