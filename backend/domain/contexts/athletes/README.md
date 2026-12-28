# Athletes

Who TrainWise coaches: it turns the identity a person signs in with into their Athlete, and keeps what TrainWise knows about them.

A User, the Clerk identity, has exactly one Athlete, and everything else a person owns belongs to that Athlete.
TrainWise serves individual people, so there are no organizations.
The Athlete is made on the User's first signed-in request, so no request ever arrives for a User without one and the app needs no separate sign-up call.
A User whose account was just erased gets no new one, as [erasing an account](../../erasure/README.md#what-is-guaranteed) explains.

A [Synthetic Athlete](../../simulation/README.md) is flagged as made up when it is made, and the flag never changes.
A User whose Athlete is real is refused one, so a person's own training is never flagged or mixed with made-up data.

## Where to start

| To change                                                 | Start at                                               |
| --------------------------------------------------------- | ------------------------------------------------------ |
| What another context or a Worker may call                 | `index.ts`                                             |
| What a Command from the phone does, and why it is refused | `app/commands.ts`                                      |
| What is stored                                            | `adapters/tables.ts`                                   |
| Which time off is allowed, and how it ends or splits      | `domain/interruption.ts`                               |
| How Thresholds are copied and their history kept          | `adapters/thresholds.ts` and `domain/thresholds.ts`    |
| Whether an Athlete has access, and how it is read         | `queries/entitlement.ts` and `adapters/revenuecat.ts`  |
| Who may be tracked, and what an Athlete agreed to         | `queries/tracking-choice.ts` and `queries/consents.ts` |

## Availability and Interruptions

A plan has to fit the Athlete's life, so the Training Engine needs to know when they can usually train and when they cannot.
Availability says how much and when they can usually train.
An Interruption is a dated period that limits training below that, such as a holiday, a busy week at work or an injury.
The app calls it time off; the code says Interruption, as [`GLOSSARY.md`](../../../../GLOSSARY.md) does.

Nothing here rebuilds a plan: the Training Engine reads these when it plans, and its [README](../../engine/README.md#interruptions-and-restrictions) says what each does to a plan.

- **Interruptions may overlap.** A holiday can fall during an injury, and refusing that would make the Athlete cut one in two to describe what happened.
  Each keeps its own Restriction, and both hold.
- **Only an illness, injury or surgery may carry a Restriction or run until cleared.** Time off for any other reason has dates, and may name Sports Still Possible instead.
  The table's checks hold this too, so a change to `MEDICAL_TYPES` is a migration as well.
- **Ending is not removing.** Ending gives it a last day and keeps it, so the Training Engine and the Coach still see that training was limited then.
- **Removing is for a mistake**, and deletes the row, health data included, so it leaves no trace.
- **Dates are calendar days where the Athlete is, and are never compared with today on the server**, which may not know their [time zone](#time-zone) and never knows how long a Command waited on an offline phone.
- **A change that leaves out a field an older app does not know keeps the stored one**, so an older phone never resets the choice to ease back in or the Sports Still Possible.
  Tests: `keeps the stored choice when a change leaves it out` and `keeps the stored Sports when a change leaves them out`.
- **Two phones** follow the rules in [`sync`](../sync/README.md#two-phones): time off is never lost to a race between them, and a late limit that asks for more rest stays beside the newer one.

### Health data

An illness, injury or surgery is health data.

- **An Interruption holds no notes**, never the Athlete's own words, only what it is and when, and what it still allows.
- **No query across athletes reads it**, or Availability.
  Test: `cannot read Availability or Interruptions`.
- **An operator may read one Athlete's only through [the health data gate](../../console/README.md#the-health-data-gate)**, which says who may, and for how long.
- **Nothing of it reaches a refusal, a log line or Sentry.** A refusal names the broken rule, a failed Command is reported by its name, and the `sync` ledger keeps each Command's answer, never its payload.
  An error is reported as [Errors and Sentry](../../../README.md#errors-and-sentry) describes.

## Chosen Sports

A plan should train what the Athlete wants to train, not only what they trained before, so they choose their Sports: running, cycling, strength and mobility.

- **At least one of running and cycling**, since strength and mobility are planned around the runs and rides.
  The phone holds the same rule, so a refused choice never shows.
- **Strength and the gym are two things.** Choosing strength says the Athlete wants it; the gym in their Availability says what equipment they have.
- **An app too old to know the Strength Focus never resets it.**
  Test: `keeps the Strength Focus when an older app sends none, and changes it when one arrives`.
- **Nothing is refused for a Goal Event.** One in a Sport left out brings that Sport back for the plan, which says so, so the order Commands arrive in never matters.
- **Until the Athlete chooses**, the Training Engine [works their Sports out](../../engine/README.md#which-sports), and the app asks once.

## Coach Settings

The Athlete decides how the Coach reaches them and what it does unasked, as section 5.3 of the [product brief](../../../../PRODUCT.md) asks.

- **A Notification's switch changes only the Notification.** What it tells of is still asked, noticed or written, and waits in the app.
- **With looking at Activities off**, no new [Activity Question](../training/README.md#activity-questions) is asked and no [Workout Review](../coaching/README.md#workout-reviews) is written.
- **With preparing Proposals off**, new evidence brings no Proposal, from [`planning`](../planning/README.md) or from [the Coach on its own](../coaching/README.md#when-the-coach-acts-on-its-own), while one already offered stays.
  Turning it back on answers the Missed Workouts left meanwhile.
- **Matching and measuring always run**, since the plan and the app's Progress tab read them.
- **Whatever the Athlete asks for always works**, such as reporting pain or changing a Workout.
- **Two phones that changed different settings both keep theirs.**
  Test: `both keep the Coach Settings they changed, the newer change of one winning`.

## Time zone

A Workout the Athlete did not do is marked missed early on their own next morning, and the Workouts on their Intervals.icu calendar follow their own days, so TrainWise keeps the Athlete's time zone.

- **It follows the phone.** Every request names the phone's zone in its `Time-Zone` header, and an Update keeps it, after travelling too.
- **An unknown one is refused, and the last good zone stays.** The Update is answered as usual, so a phone with an odd zone still gets its data, and the log never holds the zone, which says roughly where the Athlete is.
  Test: `is kept from each Update, and an unknown one keeps the last good zone`.
- **One zone per Athlete.** With two phones in different zones, such as one left at home while travelling, it follows whichever asked last.
- **When it changes, the watch and the Missed Workouts follow at once**, rather than at the next approval or nightly run.
- **Until a phone sends one**, the backend assumes any zone on Earth: a Workout is missed only once its day has ended everywhere, and for part of the day a change to today's Workout reaches the app but not the watch.

## Consents

Before TrainWise reads an Athlete's training and health data, sends anything to Anthropic for the Coach, or tells PostHog how they use the app, the Athlete says yes to it, and TrainWise can show when and to which words.
The app asks, as [`mobile/README.md`](../../../../mobile/README.md#consents) describes.

| Consent       | What the Athlete agrees to                                                                                                            | The check            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `health data` | TrainWise using their activities, sleep, resting heart rate, HRV, pain, illness, injuries, Check-in answers and how each workout felt | `agreedToHealthData` |
| `coach`       | The Coach sending what it needs to Anthropic                                                                                          | `agreedToCoach`      |
| `app use`     | TrainWise learning how they use the app through PostHog                                                                               | `trackedUserOf`      |

- **No answer means no**, for all three.
- **Each goes through its one check.** An import, a call to Claude or a PostHog event added later asks it too.
- **When and to which words.** Each answer is kept with when the Athlete gave it and the version of the words they saw, `CONSENT_WORDING`, so a later change of words can ask again.
  Test: `keeps when an answer was first given, when the same one arrives again`.
- **Health data is withdrawn only by deleting the account**, which erases what it allowed.
  Test: `refuses withdrawing the health data agreement, which only deleting the account does`.
- **Without the health data consent, none of their training or wellness is read.**
  Connecting Intervals.icu starts no Import, one already running stops at its next page, and every job that would read training or wellness from Intervals.icu or Hevy finds no Connection.
  Apple Health's summaries are refused for now, so the same ones are taken once the Athlete agrees.
  Test: `keeps no Apple Health summary until the Athlete agrees to the use of their health data, then takes the same one`.
- **Sending Workouts to the watch and to Hevy goes on without it**, since that reads nothing about them.
- **An Athlete who connected before agreeing** gets the Activities they did lately from the [nightly catch-up](../providers/README.md#the-nightly-catch-up) once they agree, not a whole Import.

### Tracking choice

An Athlete who did not allow TrainWise to learn how they use the app expects nothing about them to reach PostHog, from the app or from the server.

- **`trackedUserOf` is the one check before the server sends PostHog anything about an Athlete.** Every event takes its user ID from it, so an event cannot be sent without asking.
- **Only the Athlete's own Allow allows it**, and a Synthetic Athlete never does.
  Test: `never lets the server send about a Synthetic Athlete, whatever they answered`.
- **The iPhone's tracking setting is not consent.** Older builds sent it as `setTrackingChoice`, which the API still accepts, for their outboxes, and keeps nothing from.
  Test: `lets the server send about an Athlete only once they allowed it, never on the iPhone’s setting`.

## Thresholds and Zones

A Workout is set in Zones, so the Athlete must be able to trust that TrainWise's Thresholds and Zones are the ones they set themselves.

**The rule: TrainWise never changes a Threshold or a Zone itself. It only mirrors what Intervals.icu holds.**
An Athlete changes one in Intervals.icu, and the next Sync copies it, as [`providers`](../providers/README.md#thresholds-and-zones) describes.
When recent training shows a Threshold has likely moved, [`planning`](../planning/README.md#threshold-proposals) proposes the new value, and approving it only tells the Athlete to change it there.

- **The database holds TrainWise to it.** Only `trainwise_mirror` may write a Threshold, a Zone, the resting heart rate, the weight or their history, and only the jobs Worker's login may take that role, so no request can change one whatever its code does.
  Tests: `reads Thresholds, Zones and the Entitlement, and can write none of them, only the Athlete's time zone and consents` and `writes only Thresholds, Zones and the Entitlement, and reads only what writing them needs`.
- **Exactly as Intervals.icu keeps them**, in its units, and as many Zones as the Athlete set there rather than a fixed five.
- **The weight is mirrored under the same rule**, since a ride's [Forecast](../planning/README.md#forecasts) carries it up the course's climbs.
  It stays out of the Update, since no screen shows it; the Forecast names it among what it rests on.

### Threshold history

An Athlete wants to see months of work paying off, so TrainWise keeps how each Threshold moved, not only where it stands.

- **Threshold pace, power and heart rate only.** Zones, the maximum heart rate, the resting heart rate and the weight are left out, since none of them is a sign of getting fitter.
- **A value Intervals.icu no longer holds adds nothing**, so the history keeps the last one it had.
  Test: `keeps nothing when no value moved, and nothing for a value the Provider dropped`.
- **For anyone who connects now, it starts at the first copy from Intervals.icu**, with each Threshold held then, dated when Intervals.icu says that Sport's settings last changed, or at the copy when it does not say.
  An Activity's own Threshold would reach further back, but may not be the one in force then.

## Entitlements

RevenueCat knows who has paid, and TrainWise keeps what it says of each Athlete.

- **`whyNoAccess` is the one check**, and a grace period counts.
- **Without access TrainWise is read-only**: `COMMAND_ACCESS` names the Commands refused.
- **Only RevenueCat's API gives access**, except before launch (`entitlementOf`). Its webhook says whom to ask about, and that they had a trial, never cleared since the API forgets it.
  Tests: `stores what RevenueCat's API says, not what the webhook says` and `still counts a trial that ended, also one only the webhook told of`.
- **The app can ask at once**, and the nightly run asks for everyone without access.
- **A customer RevenueCat does not have changes nothing**.

## Export Tokens

An Athlete may let a script of their own fetch their [Export](../../../../GLOSSARY.md) without signing in, so the owner's Monday season log reads real numbers rather than screenshots, and any Athlete can keep their own log.
What it opens is the API's to decide, as [the backend](../../../README.md#export-tokens) describes.

- **Only its fingerprint is kept**, and the token is shown once.
- **It names its User**, so the API checks it as that User, under the same row-level security as a session.
  Searching every Athlete's fingerprints instead would need a role that reads across Athletes, which the API never takes.
  The User's Clerk ID is in it in plain sight: it is an identifier, not a secret.
- **It runs out**, and the Athlete may renew it.
- **The Athlete sees when it last opened an Export**, so they notice a use they do not recognise.
  A session's Export never counts as one.
- **It never makes an Athlete**, so a token for a User with none, or one erased, opens nothing.

## Limits

The numbers an athlete notices, each changed only together with its constant.
None is recorded as the owner's choice, so each is a default.

| What                                      | Limit                                  | Held by                                           |
| ----------------------------------------- | -------------------------------------- | ------------------------------------------------- |
| Hours a week they can train               | Half an hour to 40, in half-hour steps | `MOST_HOURS_PER_WEEK` in `domain/availability.ts` |
| Quiet hours, until they change them       | 22:00 to 07:00                         | `DEFAULT_COACH_SETTINGS`                          |
| The daily reminder, until they change it  | Off, and at 07:30 once turned on       | `DEFAULT_COACH_SETTINGS`                          |
| Every other Coach Setting                 | On, until they turn it off             | `DEFAULT_COACH_SETTINGS`                          |
| How long access outlasts a failed renewal | 16 days                                | `GRACE_PERIOD_DAYS`, and App Store Connect        |
| How long an Export Token lasts            | 90 days from making or renewing it     | `EXPORT_TOKEN_DAYS`                               |

## Owner choices

- A busy period, for work, family and the rest of life, is a type of time off of its own, at the owner's request (`INTERRUPTION_TYPES`).
- Check-ins have a Notification switch of their own, and with it off a Check-in still waits on Home (`notifyCheckIns`).
- The Coach is asked about separately from health data, so an Athlete can use TrainWise without the Coach (`agreedToCoach`).
- Mobility is opt-in: TrainWise plans it only for an Athlete who ticks it (`leaves out training older than twelve weeks, and mobility`).
- A subscription gives access for 1 hour past its end, since a renewal arrives late (`ACCESS_LEEWAY_MS`).
- A Synthetic Athlete has access, for demos and tests (`SYNTHETIC_ACCESS`).
- Everyone is a beta tester, free until launch, provisionally 31 March 2027 (`LAUNCH_AT`, `BETA_TESTERS`).
- A beta tester reads that their free time ended, and is offered the trial (`accessEnded`).
- From launch day, who never subscribed may set up and see a first Season Plan, no more (`whyPlanStays`).
- Without access no Proposal can be accepted, not even for pain (`COMMAND_ACCESS`).
- Without access, Insights and the last Weekly Review stay, and none are new (`gatherUpdatePage`).
