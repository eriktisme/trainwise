# Planning

What each athlete is training for: it keeps their Goal Events, the dated occasions such as a marathon or a long sportive that the rest of their training is planned backwards from.
It also keeps every Version of their Season Plan, so the plan changes only when the Athlete approves a change, and they can always see what changed and when, as [Season Plans](#season-plans) describes.
A change to part of the plan, such as moving one Workout, waits for their approval as a Proposal, as [Proposals](#proposals) describes.
When the Athlete reports pain, it keeps the Pain Report and offers a Proposal that eases the coming days, as [Pain](#pain) describes.
When their recent Activities show a Threshold has likely moved, it proposes the new one, as [Threshold Proposals](#threshold-proposals) describes.
When a Threshold has gone stale and their training has not shown where it is, it offers a Threshold Test in place of a hard session, as [Threshold Tests](#threshold-tests) describes.
When their Readiness says to go easier on a hard or long day, it offers an easier version of today, as [Easier days](#easier-days) describes.
After an A or B Goal Event is raced, it offers a Proposal that recovers from it, as [Recovery after a race](#recovery-after-a-race) describes.
It keeps each Goal Event's Forecast current and its history over the season, as [Forecasts](#forecasts) describes.
It judges each Week, once it ends, kept or not, as [Kept Weeks](#kept-weeks) describes.
After two Weeks done well over plan, it offers more Availability, as [More Availability](#more-availability) describes.

A Goal Event belongs to one Athlete, by the Athlete's ID, and holds its name, its date, its Sport, its distance, its Course, its Priority and its Targets, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names them.
The app sends each change as a Command, `addGoalEvent`, `changeGoalEvent` or `removeGoalEvent`, through [the `sync` context](../sync/README.md), which accepts it or refuses it with a reason; the payloads are in [`@repo/contracts`](../../../../packages/contracts/README.md#goal-events).

## The rules

- **More than one A.** An Athlete may have several Goal Events with Priority A, such as a spring and an autumn marathon.
  Priority says which one wins when two compete for the same training, and when two A Goal Events do, the Season Plan has to say so and show the trade-off, rather than the Athlete being stopped from adding the second.
- **No date in the past.** A Goal Event is refused when its date had already passed everywhere on Earth when the Athlete made the change, since no training can lead to it, and such a date is most likely a slip of the year.
  The API does not know where the Athlete is, so it accepts any date that was still today in the time zone furthest behind UTC, twelve hours behind it.
  It judges by when the Command was made on the phone, so a change made offline is not refused for arriving late; a phone clock ahead of the API's never counts, so the earlier of the two decides.
  A phone may hold a change offline for at most 90 days, the longest TrainWise supports, so a phone clock set further back than that counts only as 90 days ago.
  A change keeps a date that has since passed, so the Athlete can still correct the name or the Target of a Goal Event that is over; it is refused only when it moves the date into the past.
- **No more than two years ahead.** A Goal Event is refused as `goal event too far ahead` when its date is more than two years after the latest calendar date anywhere on Earth when the Athlete made the change, fourteen hours ahead of UTC; the same day two years on is still accepted.
  The Training Engine plans every Week from today to the last Goal Event, so a race decades away would make a Season Plan decades long: a race in 2099 made each Version about 428 KB and took seconds to draft, far more than an Update can carry to the phone.
  Two years covers the furthest season anyone plans for, so the limit is a refusal rather than a plan that reaches only part of the way and grows later.
  A change is refused for a date too far ahead even when the Goal Event already had it, since only an API from before this rule could have stored one.
  A Draft leaves out every Goal Event the API would now refuse as too far ahead, so one stored before this rule waits until it comes within two years, and no Season Plan reaches further.
- **Targets.** Every Goal Event has a minimum Target, and may have a stretch Target, as the glossary says.
  A Target is either simply finishing, or finishing within a time, in whole seconds.
  A minimum Target of simply finishing is what the app sends when the Athlete has no time in mind.
  A stretch Target must be harder than the minimum, so it is always a time, and faster than the minimum when that is a time too; otherwise it is refused.
  Other kinds of Target, such as a pace, a power or a place, are left out until a Goal Event needs one.
- **Sports.** A Goal Event is in running or cycling, the endurance Sports; strength and mobility have no Goal Events to train towards.
- **Changing.** A change replaces every detail of the Goal Event with the ones it carries.
  A field added to the payload later is optional, so a change from an older app that leaves it out keeps the stored value rather than clearing it; none exists yet.
- **Values no real Goal Event has.** The payload refuses a distance over 2,000 km, a Target over 14 days, a name with control characters and a date outside 2000 to 2999, as `invalid payload`, so nothing that reaches the database fails to fit it.
- **At most 100.** An Athlete may have 100 Goal Events; an add past that is refused as `too many goal events`.
  No real season has that many, and the cap keeps every Update able to carry them all.
- **Removing.** A removed Goal Event is deleted, with every detail it held, since what an Athlete trains for can say more about them than they meant to keep.
  A repeated add, which the app sends again whenever it did not hear the answer, cannot bring it back, because it carries the same Command ID and the ledger in `sync` answers it without running it.
  Changing or removing it afterwards is refused as `goal event not found`.
  The table's `removed_at` column, from when a removal only marked the row, is no longer written; the migration that made removing delete also deleted every row already marked.
  A Worker still running the old code during a deploy can mark one more, so finding a Goal Event skips a marked row, and the later migration that drops the column deletes any marked row first.

## Season Plans

The Season Plan is the promise that the Athlete stays in control: it changes only when they approve it.
So it is kept as Versions, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names them, which never change once stored.
Each Version holds the [Training Engine](../../engine/README.md)'s version, the whole input the engine planned from and the plan it made, with every reason and trade-off, so `planSeason(input)` under that engine version gives the same plan again and any decision can be replayed.

- **Drafting.** A Draft is a new Version, made from the Athlete's Goal Events, Availability, Chosen Sports once they chose, Interruptions, Thresholds and Zones, and the Training Load of their Activities in the five weeks before its first day.
  Its strength history is empty until a Provider brings one (#84), so every strength Exercise asks for a weight that leaves two reps in reserve.
  It also counts the loading Weeks in a row the current Season Plan held right before its first Week, with `loadingWeeksUpTo`, so a Draft made mid-season carries on the recovery Week rhythm the Athlete trained by, as [The season](../../engine/README.md#the-season) describes; at none, the input leaves the count out, and a change to it alone never drafts again.
  A Version approving a Draft after the Draft's first Week holds the Draft's Weeks before the one it was approved in, but the Athlete trained those by the Version before it, so the count reads them from that Version.
  The app asks for one with `draftSeasonPlan`, naming the Draft's ID, a UUIDv7 made on the phone, and the phone's today as its first day.
  A first day already past everywhere, from a Command made offline days ago, becomes the earliest today anywhere, so a Draft never plans the past, and one not yet today anywhere, from a phone clock set ahead, becomes the latest.
  Without Availability there is nothing to plan, and the Command is refused as `no availability`.
  Each Draft runs the Training Engine and stores a whole Season Plan, so the API allows an Athlete 3 a minute and refuses any more as `too many drafts`, as [Budgets in the Worker](../../../README.md#budgets-in-the-worker) describes.
  A Draft nobody approved is kept like any other Version, since a Version never changes once stored and the Athlete may look at it again; with the budget, one Athlete's Drafts grow by at most a few a minute.
- **Drafting after a change.** Each accepted Command that changes what the engine reads, a Goal Event, the Availability, the Chosen Sports or an Interruption, records a `season plan inputs changed` message, and so does a Sync of Thresholds that finds them changed; the jobs Worker then drafts again, as [Drafts after a change](#drafts-after-a-change) describes.
  Matching records one too when it was asked for Activities stored or removed on or before the newest Version's first day while that Version is approved, as [A late Activity](#a-late-activity) describes.
- **Approving.** `approveSeasonPlan` makes a Draft the current Season Plan by adding an approval; the Version it replaces stays as it was.
  Approving changes the plan from the Draft's first day on and never takes the plan's past away: each earlier day is still the one the Version current then planned, as `daysDecidedBy` reads it.
  The current Season Plan is the Version approved last.
  Approving the current one again, as a repeated Command does, changes nothing.
  A real Athlete's approval records a `deliver workouts` message in the same transaction, so the new plan's next seven days reach their watch, as [`providers`](../providers/README.md#sending-workouts-to-the-watch) describes.
  It records a `match activities` message too, so their Activities are [matched](../training/README.md#matching-activities-to-workouts) to the new plan's Workouts.
- **A begun day stays.** Approving a Draft never changes a day an approved Version already plans, from the Draft's first day up to the day before the Athlete's today, nor today once they trained on it.
  Today is in the time zone their phone last sent, or with none the day it is furthest east, as for Proposals.
  A Workout there may already be done, matched or not yet synced from the watch, so taking it away would leave the Athlete's session unmatched, asked "What was it?", and their Home empty.
  Today counts as trained on once an Activity carried out one of its Workouts, or any Activity that is training was recorded on it, matched or not yet.
  Until then, `todayAsDrafted` in `domain/season-plan.ts` lets the Draft reach today as a Proposal may, so time off from today, or a Sport it rules out, takes effect at once: a Workout the Draft leaves out of today leaves, one it eases in place takes the Draft's form, and only an easy one arrives, within what today held.
  A session done and not yet synced from the watch is the one case it cannot see, as for a Proposal.
  A later day, up to the 7 days an Activity may stand in for a Workout across, stays whole too when it holds a Workout an Activity carried out, such as one moved off today by a Workout Option or for Readiness, or one an Athlete's `replaced` answer names.
  Its Activity is matched to it there, so the Draft's own session on that day would be one the Athlete is asked to do twice.
  When the Draft plans any of these differently, `keepingDaysPlanned` in `domain/season-plan.ts` makes the Draft's plan with them as the Athlete has them, each Workout under the key it had, so under its ID, and each Week's Training Load and minutes moved by what it lost and kept.
  That plan is stored as a Version of its own, `keptIdOf` the Draft's ID, and approved in its place, so the Draft's own plan takes effect from tomorrow; approving the Draft again finds it current and changes nothing.
  It is not what the engine made of its input: it holds the Draft's input and engine version, and `kept_until` names the today up to which its days are the Athlete's, which may come from several earlier Versions.
  A kept day may push its Week past the ceiling the engine set, and the approval is not refused for it, since that load is planned or done already; a later Proposal is checked against this Version, so it may make that Week no heavier.
  It holds the Draft's input, so when the inputs moved on since the Draft, such as pain reported meanwhile, the change's own redraft would draft on top of it too.
  Approving drafts again on top of the Version it approved at once instead, kept or not, as approving a Proposal does, so the Athlete does not wait out the redraft's delay.
  It counts an Activity synced while the Draft waited too, since no redraft was asked for it then, as [A late Activity](#a-late-activity) describes.
  Whether the inputs moved is decided as the jobs Worker decides it, under [Drafts after a change](#drafts-after-a-change), so a Draft approved days after it was made is not drafted again for the days passing alone.
  A Draft approved after its first Week carries on the rhythm of the Weeks it planned there, not of the Weeks the Athlete trained, such as when a Goal Event it brought earlier made those Weeks a taper and a race while the Athlete kept loading.
  So approving also drafts again when the loading Weeks trained before today's Week differ from those the Draft planned and the difference changes the kind of a Week the engine plans from today, so the next recovery Week comes when the Athlete needs it; in Peak, Taper and the recovery after a race the count changes nothing, so nothing is drafted.
  A kept today with no Activity matched to any of its Workouts can still be eased, until one is matched, in two ways.
  Approving a Draft offers again, against this Version, each [pain](#pain) Proposal of the last seven days the Athlete has not answered, since the one drafted against the replaced Version is stale, and a pain Proposal eases or drops today's Workout.
  A report is never offered again once the Athlete approved or declined any of its Proposals, and each offer's ID names the one before it, so the newest is found by following them.
  This runs in a savepoint and only logs `pain not eased again` on a failure, so it never undoes the approval.
  An [easier day](#easier-days) for Readiness is offered against whichever Version is current at the next Update.
  A day no approved Version plans, such as every day of a first Season Plan, is the Draft's.
  The phone, approving offline, keeps the same days by the same rule from the current Version it holds, as [the app's README](../../../../mobile/README.md#the-season-plan) describes.
- **The plan with its past.** A Draft starts on today, so the Version approving it plans nothing before.
  What shows the Athlete their plan, the Update the phone reads, the Forecasts' Phase and the Coach's `week` and `workout` tools, reads `seasonPlanWithPastOf` or `seasonPlansOf`, which put the days before the current Version's first back with `withPastDays` in `domain/season-plan.ts`.
  Each earlier day comes from the Version that decided it, each Workout under its key, so its ID and its match hold, and the Week split by the approval holds the earlier Version's days before it and the Draft's after.
  A Phase the Draft carries on, such as Base approved in its middle, stays one, so its Weeks count on, rather than starting again at week 1.
  Only Versions reaching the current one's first day without a gap count, since one before a gap is an earlier season.
  It is read, never stored: a Version stays what the engine planned, and a change to the plan is still made to the current Version itself, as a Proposal is.
  So a Version approved before this rule shows its past at once, with nothing to change in the data.
- **Stale Drafts.** A Draft is refused as `season plan moved on` when another Version was approved after it was drafted, since it was made against a plan that is no longer the Athlete's, and as `newer draft` when a later Draft holds later changes.
  A Version the Athlete does not have, another Athlete's included, is `season plan not found`.
  Each refusal carries one sentence the app shows.
- **Declining.** `declineSeasonPlan` keeps the Season Plan as it is and stops offering the Draft, by adding a row to `planning.season_plan_declines`; the Version stays, as every Version does.
  What the Draft was made from stays saved, such as the Goal Event the Athlete added, but the plan does not train for it until a later Draft holds it.
  An Update never sends a declined Draft, so the card leaves every phone, and approving one afterwards is refused as `season plan declined`.
  Declining the current Season Plan is refused as `season plan approved`, and declining before any plan is approved as `no season plan to keep`, since there is nothing to keep; the app offers no Decline on a first plan.
  Declining a stale Draft is accepted, so the Athlete can always clear what their phone shows, and so is declining again.
- **A decline stands** until a Draft is drafted after it: a Version a Proposal's approval made is no Draft, so it never ends one.
  While it stands only a change of the Athlete's own drafts again, and that Draft holds the declined change too, since it reads every input as it is now.
  So neither a synced Activity, through [A late Activity](#a-late-activity), nor an approved Proposal, which drafts again when the inputs moved, offers the declined change again: `nothingNewSinceDecline` in `app/season-plans.ts` draws nothing when the inputs hold no more than the declined Draft's.
  Nor does undoing the declined change draft anything, such as removing the race again, since the inputs then hold no more than the plan the Athlete kept.
  The Athlete can still ask for a Draft themselves at any time, with `draftSeasonPlan`, as the app's "Draft a plan with them" does.
- **What a Draft was made from.** An Update gives each Draft its `changes`: what the Athlete changed since the Version it was drafted on, each Goal Event and time off by name and day, and the rest, Availability, Chosen Sports, Thresholds and a new Pain Report, as a line each, from `inputChanges` in `domain/input-changes.ts`.
  Activities never count, since they are what the Athlete did, not a change, and neither does a course, which shapes only the Forecast.
  A change the Athlete declined in the Draft just before it is marked `declinedBefore`, so the card can say this Draft brings it back.
  While a decline stands, every page also carries `notPlanned`: how the inputs now differ from the current Version's, which the Plan tab shows as "Not in your plan" and the Coach's `week` tool gives, so it can say why a race is not in the plan; it is null once nothing is left out.
- **One at a time.** Drafting and approving take a lock on the Athlete for their transaction, so a Draft the jobs Worker makes and an approval the Athlete sends never interleave.

### Drafts after a change

The Athlete often changes several things at once, such as their time off and then its last day, and each change should not leave a Draft of its own.
So a change waits before it drafts: the jobs Worker relays a `season plan inputs changed` message with a delay, `SEASON_PLAN_DRAFT_DELAY_SECONDS`, 120 seconds deployed and 2 locally, and when it arrives:

1. If a later message of the same kind for the same Athlete was recorded, it does nothing, since that one drafts with every change so far.
   So a burst of changes, each within the delay of the one before, makes one Draft, from the last change, however long the burst lasts.
   A later message that died does not count, since it will never be handled; if it dies after this one was handled, the burst makes no Draft, the dead letter is reported to Sentry, and the next change drafts.
2. Otherwise it acts as the Athlete, through `asRealAthlete`, so it never drafts for a Synthetic Athlete.
3. It drafts nothing for an Athlete without any Version, who asks for their first themselves.
4. It drafts nothing when the newest Version was drafted from the inputs as they are now, since that Version already holds the change.
   So when the phone sets the Availability and asks for a Draft at once, as setting up does, the change's own Draft never pushes the Athlete's aside, which approving would then refuse as `newer draft`.
   Nor does a Goal Event changed and changed back within the delay draft anything.
5. It drafts nothing while a declined Draft stands and the inputs hold no more than it or the plan the Athlete kept, as [Declining](#season-plans) describes.

An integration spec that never sends a burst can set the delay to 0 with the `seasonPlanDraftDelaySeconds` setting of `startTestEnvironment`, rather than wait 2 seconds for each Draft.

`inputsMoved` in `domain/season-plan.ts` decides step 4, and approving a Draft or a Proposal asks it too.
Each reads the inputs on the Version's own first day, so the days passing alone never draft.
It compares them with the Version's input, never when each was written: an approval reads the inputs and stores its Version a moment later, so a change committed in between is older than that Version yet missing from it, and is still drafted.
While a Draft waits, it leaves the Activities out of the comparison, so an Activity imported while a change waits never pushes the Athlete's Draft aside.
Once the newest Version is approved, so no Draft waits, the Activities before its first day count too, as [A late Activity](#a-late-activity) describes.
It leaves the engine version out too, so a new engine version alone drafts nothing; the next Draft a change makes is drafted by it.

The Draft and the record that the message was handled commit in one transaction, the Athlete's, which takes the relay's role for the record, so a message delivered twice drafts once.
A Draft made after a change starts on the newest Version's first day while that is still today somewhere, since it was the Athlete's own today; once it is not, it starts on today in UTC, because TrainWise does not know the Athlete's time zone yet.
An Activity in the history counts on its own day, where the Athlete was, as matching dates it, so an evening run west of UTC on the day before the first day is history and a morning run east of UTC on the first day is not.
A Version stored before [#420](https://github.com/eriktisme/trainwise/issues/420) dated its history in UTC, a day off each Activity's own day, in one direction for one Athlete: a day later west of UTC and a day earlier east of it.
So the comparison also takes the history as unchanged when it matches once every stored day moves one day the same way, leaving out the Activities on the window's opening day, which may sit either side of it in the two readings.
Dating alone then never drafts, while an Activity added, removed or moved by itself still does.
The rule holds for every Version, since one stored since matches its own reading exactly, and a real change seldom moves every Activity by one day.
The approved Season Plan stays as it is until the Athlete approves the new Draft.

### A late Activity

A watch may sync a run after the plan it belongs before was drafted, such as Tuesday's run synced on Wednesday after a Draft starting Wednesday was made.
The engine reads the Activities of the five weeks before a plan's first day, so that run's load belongs in the plan's history, and it reaches it through a Draft the Athlete approves, never by pushing aside one they have not answered.

- **Approved, no Draft waiting.** When matching, in the jobs Worker, was asked for by storing or removing Activities, which marks its message `stored`, it asks `redraftForHistory` about the first of their days, where the Athlete was.
  When that day is before the newest Version's first day and that Version is approved, it records a `season plan inputs changed` message in matching's own transaction, so a repeated matching message rolls it back with the rest.
  It takes the Athlete's Season Plan lock first, so an approval in flight either reads the Activities or is seen approved; a redraft that finds the history unchanged drafts nothing.
  Matching asked for without storing anything, as the nightly run, an approval or explaining an Activity again ask, asks for no redraft.
  The message waits and drafts as any change does, under [Drafts after a change](#drafts-after-a-change), and its ID is a UUIDv7 like theirs, since a burst is drafted by its last message in ID order.
- **A Draft waiting.** Matching asks for nothing, and the redraft of any other change leaves the Activities out of its comparison.
  Approving that Draft then finds the history moved since it was drafted and drafts on top of the Version it approved at once, as [Approving](#season-plans) describes.
- **A first plan approved before the history import ends** is the first case: each page the Import stores is matched, and asks for a redraft.

A Draft is no Notification, so a redraft sends the Athlete nothing; the phone receives the new Draft through its next Update, as any Draft.
Kept Weeks, and the [Weekly Review](#weekly-review) read from them, stay as they were judged, as [Kept Weeks](#kept-weeks) describes, and a Workout marked missed is no longer missed once its late Activity is matched, as [Missed Workouts](#missed-workouts) describes.

A Synthetic Athlete gets their Availability and an approved Season Plan from seeding instead, as [the simulation](../../simulation/README.md#in-the-local-environment) describes.

## Proposals

Every adaptation of the plan to what happened, such as a Missed Workout or reported pain, waits for the Athlete's approval.
A Draft makes the whole Season Plan again; a Proposal, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names it, changes part of it and names the Version it was drafted against.

- **What it holds.** Its changes, each a Workout added, removed, moved or changed: the key of the Workout it changes in that Version, null for one added, and the Workout as it will be, null for one removed.
  It also holds why it is proposed, as the engine's reason codes, the engine version that checked it, and the input it was checked against.
- **Drafting.** `draftProposal` drafts one against the current Season Plan, for what adapts the plan on the server: the Missed Workout, pain, changing a Workout by hand, [more Availability](#more-availability) and the Coach slices.
  The drafter names its ID, so drafting the same Proposal twice keeps one.
  The phone never sends changes of its own: it approves or declines what TrainWise offers, and the Commands that draft name what the engine makes, never the changes: `chooseWorkoutOption` a [Workout Option](#workout-options), and `proposeScenario` a [Scenario](#scenarios).
  `applyWorkoutOption` names a Workout Option too, but makes it at once, as the Proposal it drafts is accepted as it is drafted.
  The other is `draftTestProposal`, which only the local API accepts, as it does `noop`: it drafts a Proposal shortening the next easy run or ride after today by 10 minutes that the engine accepts, with no reasons of its own, and sent again finds the one it drafted, so the app's Maestro flows can walk a Proposal; with `exercises` it instead swaps the first Exercise of the next strength Workout for one without weights it lacks, for `maestro/exercise-change.yaml`.
  `planTestWorkoutToday`, local-only too, moves the next run or ride to today and approves the Version that makes, skipping the rules and the begun day a Proposal keeps, so `maestro/activity-question.yaml` has a session planned today on any day, and with `hardOrLong` the next hard or long one, so `maestro/check-in.yaml` has a day a Check-in may be asked on; sent again, or on a day that has one, it changes nothing, and with a Draft waiting it refuses rather than push the Draft aside.
  `judgeTestWeek`, local-only too, judges the Week before this one as kept or not, at 91% or 58% of a made-up 455 Training Load, so `maestro/weekly-review.yaml` has a [Weekly Review](#weekly-review) on any day after Monday's early hours; a Week already judged stays as it was, so judging it the other way needs `pnpm env:reset backend`.
  `raceTestGoalEvent`, local-only too, adds an A Goal Event, "E2E 10 km", today, plans it as today's Workout, sets its Targets around the Forecast it gets, and records a 10 km run that finishes inside it, or slower than it with `slower`, so `maestro/race-recap.yaml` has a race to recap on any day; sent again the same day, it keeps the race already run and asks matching again, which offers its recovery again if a newer plan left the last offer behind.
  `seedTestSeason`, local-only too, gives an Athlete with no approved plan the `two-event` Synthetic Athlete's season with a month of its plan behind it, carried out and matched, as [seeding](../../simulation/README.md#in-the-local-environment) does, so `maestro/what-to-work-on.yaml` has a judged Strong Point and Limiter; with a plan already, it refuses and changes nothing.
- **Building back gradually.** When the changes only take load away, `withBuildBack` adds the engine's [`buildBackGradually`](../../engine/README.md#building-back-gradually) trims to the Weeks after them, so a lower Week never leaves the next one ramping past its load limit; the Proposal stores them with its other changes, so approving makes them too.
  Every drafter gets them, since every Proposal is drafted through `draftProposal`.
- **Checked before it is offered.** The [Training Engine](../../engine/README.md#checking-a-change)'s `checkChange` checks the plan with the changes made: load limits and hours, hard days apart, the Athlete's days, double days and gym, Interruptions and their Restrictions, and the easy restart after time off.
  It checks them under the Athlete's inputs as they are now, not as the Version read them, so an Interruption or Restriction reported since is kept, and the Proposal stores those inputs.
  One that breaks a rule the plan kept is answered `rejected` with the rules it breaks and is never stored, so it is never offered.
  One that names a Workout the Version does not have, adds one outside the plan's days, or changes nothing is `not drafted`.
  So is one larger than the contract lets an Update carry, more than 100 changes or 20 reasons or a reason word over 64 characters (`too large`), since one the phone could not read would stop every Update.
  A change that reaches the Athlete's today or a day before it, in the time zone their phone last sent, or with none the day it is furthest east, is `not drafted` as well, so a Workout that may be done or matched is never rewritten (`day begun`).
  The one exception is today while no Activity has been matched to a Workout of today, through the training context's `workoutDoneOn`, the same test that keeps today on the watch as it was done: a change may then reach today as long as the engine's `keepsTodayNoHarder` holds: a Goal Event of today stays, at most marked for the Athlete to confirm; any other Workout of today may only leave, for a later day or altogether, or be replaced in place by the same session no heavier and no longer, only an easy Workout may arrive, and today's Training Load and minutes never grow, such as moving today's Workout to a later day, [easing it for Readiness](#easier-days) or easing or dropping it for [pain](#pain), so a day the Athlete may have begun never gets harder.
  An Activity done today that has not synced yet is invisible to that test, so the moved Workout keeps the day it came from, as its `moved` reason, and [matching](../training/README.md#matching-activities-to-workouts) files an Activity of its Sport on that day as the moved Workout; the session done before the move counts, and the later day does not plan it twice.
- **Approving.** `approveProposal` makes the next Version: the one it was drafted against with exactly its changes, each Week's Training Load and minutes moved by what it lost and gained.
  A Week a change touched keeps only the reasons that say what it aims for and why, such as `progression`, through the engine's `weekReasonsAfterChange`, and drops those that say what it holds, such as `strength-no-room` or `long-too-short`, so the phone never shows a reason the change made false.
  They are dropped rather than worked out again because the engine judged them while it filled the Week, on its day rules, the trim and its limits, none of which the changed Week carries, so it cannot judge them again from the Week alone.
  It approves that Version the way approving a Draft does, so a real Athlete's approval records `deliver workouts` and `match activities`, and the changed Workouts reach their watch and Hevy.
  The Version's ID comes from the Proposal's, and approving again, as a repeated Command does, changes nothing.
  A Workout's ID comes from its day and place, so a moved Workout gets a new ID and the rest keep theirs.
  One changed on its own day keeps its place, and every untouched Workout on a day a change touched keeps the key it had, stored on it, so a change never renumbers the rest.
  A new one takes a place after every place its day used, stored on it too, so it never takes the ID, and the Intervals.icu event, of a Workout just removed.
  Approving checks the changes again under the inputs as they are now, and refuses one that breaks a rule as `proposal moved on`, and one for a day that has begun as `proposal too late`.
- **Stale Proposals.** A Proposal drafted against a Version that is no longer current, such as one approved offline after the Athlete approved a Draft, is refused as `proposal moved on` and never applied.
  Drafting it again against the current Version is the drafter's job, since only it knows what to change.
- **Declining.** `declineProposal` leaves the Season Plan as it is, and the Proposal is no longer offered; approving it afterwards is refused as `proposal declined`, and declining an approved one as `proposal approved`.
- **After a Proposal.** A Version a Proposal made holds its base's plan with the changes, and its base's input and engine version, so it is not `planSeason(input)` again: it replays as the Version it was drafted against with the Proposal's changes, which the answer that made it names.
  Its input does take out each day the Proposal takes out of time off, `withDaysOut` in `domain/proposal.ts`, since its changes already plan that day, so the Version reflects it and that day alone never drafts again.
  It keeps its base's `kept_until` too, since it holds the same kept days, so the loading Weeks trained still count from the Version before a Draft approved late.
  A Draft waiting when a Proposal is approved could no longer be approved, and the change it held may have no redraft still to come.
  So when a Draft waited, or the inputs moved on since the base was drafted, as [`inputsMoved`](#drafts-after-a-change) decides, approving drafts the whole plan again on top of the new Version, from the inputs as they are now, so no change the Athlete made is lost.
  That Draft makes the whole plan again, without the Proposal's changes.
- **In the Update.** `proposalsOf` answers the Proposals the Athlete may still approve, oldest first and at most 20: drafted against the current Season Plan, not yet answered, on days not yet begun, and breaking no rule under the inputs as they are now, since any other would only be refused.
  The API also checks each against the contract before sending it, and logs only the ID and where it broke the contract of one it leaves out.
  An Update carries them whole on every page, each change as the Workout's ID before and the Workout as it will be after, with the ID it will have.

## Workout Options

When a Workout does not fit the day, the Athlete can move it, swap it with another, put it on a day beside another, shorten it or make it easier, and TrainWise offers only the ways the [Training Engine](../../engine/README.md#changing-a-workout-by-hand) checked, each a Workout Option.

- **In the Update.** `lastPageOf` answers the options of every Workout of the current Season Plan from the Athlete's today, while nothing today is done, to the end of next Week, as the Athlete applies them by hand: to every day after today up to the end of next Week, in either Week, a move onto a day that already has a Workout being a `share`, and today's Workout only to a later day of its own Week.
  They are checked under the Athlete's inputs as they are now, those left out with the rules they would break, so the phone can say why each day is refused without signal.
  For the two-event Synthetic Athlete's 14 Workouts in those two Weeks and their 354 options, they take about 38 ms of CPU on a laptop, and 54 ms the first time.
  The API sends them as `workoutOptions` on an Update's last page only, each Workout and a swap's other Workout by its ID, a shortened or eased one with what it `becomes`, and checks each against the contract first, as it does Proposals.
- **For the Coach.** `workoutOptionsOf` answers the same Workouts' options as the Coach's `workout_options` tool reads them, each inside its Workout's Week, a move onto a day with a Workout still a `move`, so what the Coach is told stays as it was.
- **Applying one by hand.** `applyWorkoutOption` names the change, a UUIDv7 made on the phone, the Workout, the kind, the day and, for a swap, the other Workout.
  It drafts the option again under the inputs as they are now and makes it at once, with no Proposal to accept, since the Athlete chose it and the engine checked it: a Proposal of exactly its changes and its trims, accepted as it is drafted, whose reason carries `by: 'athlete'`, so the plan's history of changes shows it as the Athlete's own and the Coach can see why the Week looks different.
  One the plan as it is now no longer allows, such as after a Draft accepted on another phone or time off a sync brought, is refused as `change not made`, its message naming the first rule it would break in the words the phone gives that rule, so the phone puts it back and Home says why.
  Sent again, it finds the Proposal it made and changes nothing.
- **Undoing one.** `undoWorkoutChange` names the change it undoes, and puts back each Workout it changed as it was, checked and kept the same way.
  It is refused as `change not undone` once the plan no longer holds one of those Workouts as the change left it, such as after a Draft was accepted.
- **Choosing, for the Coach and older phones.** `chooseWorkoutOption` names the Proposal it drafts, a UUIDv7 made on the phone, the Workout, the kind of option, the day and, for a swap, the other Workout.
  It drafts the option again under the inputs as they are now and drafts a Proposal of exactly its changes and the trims [building back](#proposals) gave it, so the Proposal holds what was offered and waits for approval like any other.
  It is refused as `workout not found` for a Workout the current Season Plan does not hold, `proposal too late` for one on a day begun, today once something today is done, and `option not offered` for one the engine no longer offers or leaves out.
  Drafting that the engine offered should never reject it, so a rejection or a Proposal too large is refused as `option not offered` and logged with the Workout's ID alone.
  Sent again, it finds the Proposal it drafted and changes nothing, even once that Proposal has moved the Workout.
- **Into time off.** Once the Athlete tells the Coach they can train on a day of their time off after all, `workoutOptionsOf` with that day checks every option as if the day were out of each Interruption covering it, and `chooseWorkoutOption` with `outOfInterruption`, which only the Coach sends, drafts the option with an `out-of-interruption` reason per Interruption, its ID and the `day`, before the option's own.
  The Proposal is checked under the inputs with that day taken out, `inputUnder` in `domain/proposal.ts`, so hard and long days, the load limit, Availability and the easy days after the shortened time off all still hold.
  Approving it takes the day out through the [`athletes`](../athletes/README.md#availability-and-interruptions) context's `takeDayOutOfInterruption`, the later part of one it splits taking an ID from the Proposal's, `splitIdOf`, and the Version it makes holds that day out in its input, as [After a Proposal](#proposals) describes.
  So, unlike more Availability, it leaves no Draft waiting: the Athlete accepted the change, and a Draft made the whole plan again without it, which accepting would have undone.
  A day the Athlete took out themselves meanwhile leaves nothing to take out, and the move is checked as it stands.
  It is never offered on the phone's own options, since only the Athlete's word to the Coach reopens a day they set aside.
  The local API's `draftTestProposal` with `timeOff` adds two days of travel where the first offered move lands, or the first offered swap on a day whose Week leaves no move clean, and drafts that option, so the app's flow can walk one.

## Changing a strength Workout's Exercises

An Athlete may want different exercises in one strength session, such as a row for some upper body, so the Coach drafts that as a Proposal with `draftExerciseChange`, and approving it changes that one Workout.

- **The catalogue and the Exercise List.** The Coach names Exercises by their keys from the engine's catalogue, or brings in one from the Athlete's [Exercise List](../providers/README.md#the-athletes-exercise-list) in Hevy, and swaps, adds or takes some out; the engine's `withExercises` refuses a key outside the catalogue, one from the list with no catalogue Exercise to size it from, one the Workout does not hold, one twice, none left, more than six, or one with weights for an Athlete without a gym.
- **The engine prescribes.** A new Exercise gets the sets, reps and rest that a template of the Workout's own length gives it, or, for one from the list the catalogue lacks, those of its [closest catalogue Exercise](../../engine/README.md#changing-one-workouts-exercises), and a weight from the Athlete's strength history; one it keeps stays as planned, and the Workout keeps its day, minutes and Training Load.
- **One Workout, in place.** The Proposal's one change keeps the Workout's key, so its ID holds, and once approved its Hevy routine is sent again to the same slot, which updates it in place.
- **Why.** It carries the reason `exercises-changed`, naming the keys added and removed, which the phone words.

## Changing a strength Workout by hand

An Athlete with Hevy can change a strength Workout's Exercises from the phone, offline, from today to the end of next week: sets and reps, a swap from their Exercise List, and the order.
The Command `changeWorkoutExercises` carries every Exercise of the Workout as an edit of the one planned, and `changeWorkoutExercises` in `app/exercise-edits.ts` checks it with the rules of [`@repo/strength`](../../../../packages/strength/README.md), which the phone applies first, so a change it would refuse never shows.

- **Not a Proposal.** The Athlete made it, so it waits for nobody, and no Version changes: `planning.exercise_changes` keeps one change per Workout, with the planned Exercises it was made from as `base`.
  It lies over the Workout at read time, in the Update, Hevy's routine and the Coach's tools, only while the current plan still plans those Exercises; a Draft that plans them otherwise drops it.
- **Refused, not trimmed.** A change outside the window, beyond a range, over the Week's load limit, needing a gym the Athlete lacks or naming an exercise no longer in their list is refused whole, and the phone says why.
- **As planned again.** A change that leaves every Exercise as planned deletes the row.
- **To Hevy.** An accepted change asks for the Workout's routine to be sent again, so Hevy shows it.
- **Only with Hevy.** Providers' `hevyInUse` says whether the Connection works; the Exercise List and the change both need it.

## Liking and avoiding exercises

An Athlete with Hevy can like or avoid exercises of their Exercise List, so their strength sessions hold what they enjoy and never what they hate.
The Command `markExercise` likes, avoids or clears one, by its Hevy ID; `app/exercise-marks.ts` refuses one no longer in the list, one no strength session holds, one without Hevy, and a like past [`MOST_LIKES`](../../engine/README.md#liked-and-avoided-exercises) for the Strength Focus.

- **A snapshot.** `planning.exercise_marks` keeps each mark with the title, type, muscle group and equipment the list had then, so planning sizes it without reading providers' list.
- **Kept, not deleted, while Hevy is disconnected.** Providers sets `in_use` false when Hevy disconnects and true when it connects again; only marks in use reach the plan input or the Coach.
- **One Draft for many marks.** Each accepted mark announces `season plan inputs changed`, which the jobs Worker drafts from once the marks settle, and the Draft names the change `exercises`.
- **The Coach knows them.** The Coach's `hevy_exercises` tool says which found exercises the Athlete likes or avoids, and lists them all.

## Scenarios

The Athlete can ask "what if?" about their season and see what would change, without anything changing in their real plan, as section 15.2 of the [product brief](../../../../PRODUCT.md) asks.
A Scenario, as [`GLOSSARY.md`](../../../../GLOSSARY.md) names it, is that what-if explored on a copy of the Season Plan; it may lead to a [Proposal](#proposals).

- **The what-ifs.** More or fewer hours of a Sport each week, missing a week, another Priority for a Goal Event, another strength session, or less volume overall, as the [Training Engine](../../engine/README.md#scenarios) plans each.
- **Planned as the real plan is.** `exploreScenario` reads the Athlete's inputs as they are now from the current Version's own first day, the same inputs a Proposal is checked against, and has the engine's `planScenario` plan them with the change and `planSeason` plan them without it.
  Only the difference between those two goes onto the current Season Plan, from the day after today, so the Scenario shows the plan as it is with the what-if's own effect and nothing else, such as an earlier Proposal undone.
  Today stays as planned, since it may already be on the watch or done.
  Where keeping today leaves today's Week over a limit the Scenario's own Week keeps, the Scenario starts the Week after.
  The changes are made, and later Weeks [built back](#proposals), exactly as drafting a Proposal makes them, so the plan shown is the plan its Proposal makes.
- **Kept apart.** Nothing is stored: no Version, no Proposal and no message, so the real Season Plan and the watch stay as they were.
  An explored Scenario is not kept either; asked again, it is worked out again from the plan and inputs as they are then, since that is cheap and the real plan moves on.
- **Said why it cannot.** The engine refuses a what-if it cannot plan, each with a code the app words: a week that is not a whole week still to come or outside the plan, a week already off, a Goal Event not found, already past, already that Priority or inside an Interruption, since no Priority trains through time off, fewer than one hour a week, or fewer hours of a Sport the plan does not train.
  The plan with the change is then checked with `checkChange` under the inputs with the change made, so a missed week counts as time off, and one that would break a rule is refused as `breaks-rules`, with each rule and day.
- **The comparison.** Each Week from the one holding tomorrow, its Training Load and minutes in all and of each Sport, before and after, whether any Workout changes, and for a Week that does, the engine's reasons for the Scenario's Week, of which the phone gets only those in `WEEK_REASONS_FOR_PHONE`, as for a Version's Week.
  For each Goal Event ahead, Fitness, Fatigue and Form the morning of it, from the Activities up to today and the plan's Workouts after, and its Forecast's range on the day, how sure it is, how likely each Target is and what holds it back, on each plan.
  The trade-offs the Scenario's season makes that the plan as it is does not, such as `a-events-compete`, come with it.
  `POST /v1/scenarios` answers it in the shape [`@repo/contracts`](../../../../packages/contracts/README.md) gives `Scenario`, within the `SCENARIOS_LIMIT` [budget](../../../README.md#budgets-in-the-worker).
- **Made a Proposal.** The comparison says whether it can become one, or why not: `no-change`, `too-large`, more than the 100 changes a Proposal holds, or `breaks-rules` under the Athlete's own inputs, such as more hours than their Availability gives, since a Proposal changes the plan and never the Athlete's settings.
  The `proposeScenario` Command names the Proposal's ID, a UUIDv7 made on the phone, and the what-if; it explores it again and drafts the changes through `draftProposal`, with a `scenario` reason naming the what-if, so approving it makes the plan the Scenario showed.
  It is refused as `scenario too large` with a sentence saying to change the settings instead, and as `scenario not proposed` for any other reason it cannot be one now; sent again, it finds the Proposal it drafted.
  A what-if over a whole season, such as more hours or less volume for an Athlete with many Workouts, is often too large for one Proposal; changing the setting itself, their Availability or the Goal Event's Priority, drafts the whole plan again instead.
- **Through the Coach.** The [Coach](../coaching/README.md#tools) explores a Scenario and drafts its Proposal through the same `exploreScenario` and `proposeScenario`.

## Race Week

In the week before an A or B Goal Event the Athlete gets their Race Week: how to pace it, what is left of the Taper and a Fuelling Checklist, which the [Training Engine](../../engine/README.md#race-week) works out.

- **In the Update.** `lastPageOf` loads the current Season Plan and the Athlete's inputs once, as they are now, and works out from them both the Workout Options and, when asked, the Race Week of each A or B Goal Event the plan holds on its day, so a changed Target, Threshold or Pain Report shows at once.
  The API asks for Race Weeks only when `raceWeekNear` finds an A or B Goal Event within 8 days of now in UTC, a day either side of any Athlete's today, so an Update without one loads nothing more.
  It sends both on an Update's real last page only, with no more Activities or Coach turns to come, the Taper's Workouts by their IDs, the soonest 10 Race Weeks at most, each checked against the contract first.
  Nothing is stored: a Race Week is worked out again on each Update, and one whose Goal Event has passed simply stops arriving.

## Pain

When the Athlete says something hurts, TrainWise stops pushing: it offers a Proposal that takes what is hard or painful out of the coming days, says to see a professional when it may matter, and never names a diagnosis, as section 7 of the [product brief](../../../../PRODUCT.md) asks.

- **One way in.** `reportPain` in `index.ts` is the safety rule, and everything that hears pain hands it there: the `reportPain` Command, the answer "it hurt" to an [Activity Question](../training/README.md#activity-questions), soreness that hurts in a Check-in, and a Pain Report the [Coach](../coaching/README.md) drafted, once the Athlete confirms it in the app as a `reportPain` Command.
  It keeps the Pain Report, then drafts the Proposal, so no model decides what is safe.
- **What is kept.** A Pain Report is where it hurts, from a closed list, how much, mild, moderate or severe, and whether it changes how the Athlete moves, with no words of their own, since it is health data; the payload is in [`@repo/contracts`](../../../../packages/contracts/README.md).
  Its day is the Athlete's own day when the Command was made, in the time zone their phone last sent, held between three days before the API's today and today, so a phone clock far behind or ahead never puts it outside the days a plan reads.
  It is kept apart from what was measured, in `planning.pain_reports`, never with an Activity.
- **The rule.** The [Training Engine](../../engine/README.md#pain) turns each Pain Report into a Restriction for the coming days and the changes that keep the plan inside it: severe pain, pain that changes how they move, pain in the chest or pain that lasts a week stops training and says to see a professional, `see-a-professional` in the Proposal's reasons, which the app words in fixed words that name no condition.
  Pain reported again lengthens the Restriction, never lifts it.
- **In every later plan.** The input the engine plans and checks from carries the Pain Reports of the five weeks before its first day, so a Draft, a redraft after a change or another Proposal keeps the Restriction too, and no Goal Event or Target loosens it.
  An input without any leaves them out, so a Version stored before them still repeats exactly.
- **The Proposal.** It is drafted with `draftProposal`, so it is checked like any other, and its ID comes from the Pain Report's, so the same report arriving twice keeps one report and one Proposal.
  It reaches today too while no Activity has been matched to a Workout of today, through `workoutDoneOn` as for every Proposal: today's Workout is then eased in place or taken out, never made harder, and a Goal Event today stays, only marked for the Athlete to confirm, and nothing changes until the Athlete approves.
  Once an Activity is matched to one of today's Workouts, it changes only the days after today.
  There is none without a Season Plan, or when nothing in the coming days breaks the Restriction; the report is still kept, so the next plan honours it.
  The Command is always accepted, and `reportPain` answers what the report limits and what became of the Proposal.
- **Approving it** makes the next Version as any Proposal does; since the inputs now hold the Pain Report, approving it also drafts the whole plan again on top of it, as [After a Proposal](#proposals) describes.

## Threshold Proposals

Every Workout's targets are set from the Athlete's Thresholds, so when their fitness moves, the Thresholds should follow, but never from one good day, and never without the Athlete, as [`GLOSSARY.md`](../../../../GLOSSARY.md) says.
So when recent Activities show a Threshold has likely moved, TrainWise proposes the new value, with the Activities that show it, and the Athlete approves or declines.

- **The rule.** The [Training Engine](../../engine/README.md#spotting-a-moved-threshold)'s `likelyThresholds` spots it, from the Athlete's Thresholds and the runs and rides of the last six weeks with what [measuring](../providers/README.md#measuring-activities) found in them: a ride's power from its best 20 minutes, a run's pace at the threshold heart rate.
  `adapters/threshold-proposals-postgres.ts` copies the records onto the engine's input through `thresholdsInputFrom`, with each Activity on the day it started where the Athlete is, as for [Forecasts](#forecasts), and the day each Threshold was last set at Intervals.icu, there too, before which no Activity counts.
  So two sessions on one of the Athlete's days count as one day, and a late evening run counts on its own day; with no time zone, both are on their UTC date.
  An answer given while evidence was dated by its UTC day keeps covering its Threshold: its day is at most one off, so it asks again at most a day sooner or later, and one offered but not answered may take a new ID once, as when a newer day shows the move.
- **Worked out afresh.** A Threshold Proposal is not stored: `thresholdProposalsOf` works out each one again from the records as they are, so one that new Activities change, or that a changed Threshold settles, simply stops being offered.
  Its ID comes from the Athlete, the Threshold and the day of its newest evidence, so it holds while older evidence ages out of the six weeks, and a newer day showing the move makes a new one.
- **What it shows.** The value now and the one proposed, how sure TrainWise is, the Activities that show it with what each says, each Zone's ceiling in the Athlete's own numbers before and after, and the current Season Plan's Workouts from tomorrow whose targets are set from it.
- **Not offered unasked.** While the Athlete turned off preparing Proposals in their [Coach Settings](../athletes/README.md#coach-settings), `thresholdProposalsOf` looks only at Activities from before the day they did, so new evidence offers none, and one already offered stays, with the same ID, so the phone never notifies of it twice.
- **Approving changes no Threshold.** TrainWise only follows the Thresholds the Athlete sets at Intervals.icu, as [`athletes`](../athletes/README.md#thresholds-and-zones) holds it, so `approveThresholdProposal` records the answer and the app tells the Athlete to change it there.
  The next Sync copies it, a changed Threshold drafts the Season Plan again, as [Drafts after a change](#drafts-after-a-change) describes, and the new Threshold's day leaves the old evidence out, so nothing is proposed again.
- **Declining keeps the Threshold.** `declineThresholdProposal` records the answer, and either answer covers that Threshold up to the day of its newest evidence: TrainWise proposes it again only once 3 later days show it moved, as many as it took to propose it, so one more good day never brings it back.
- **Answering what is no longer offered.** An answer for a Threshold Proposal newer evidence has replaced is refused as `threshold proposal not found`, and one that contradicts the answer already given as `threshold proposal approved` or `threshold proposal declined`; the same answer again is accepted and changes nothing.
- **A Threshold Test decides alone.** An Activity [matched](../training/README.md#matching-activities-to-workouts) to a [Threshold Test](#threshold-tests) of the plans kept for the six weeks, and completed, carries the average speed and heart rate over the last 20 minutes of the test's work, read from each step's distance and heart rate in the comparison, which matching keeps whatever the step planned; the engine takes the newest hard one on its own, as [the engine](../../engine/README.md#spotting-a-moved-threshold) describes.
  An Activity the Athlete said replaced the Workout, a test cut short, and one with no laps to tell its steps apart carry nothing, and count as ordinary Activities.
  An answer covers a Threshold until a later test, however few days it took.
  A run's test may bring two Threshold Proposals, its pace and its heart rate, each answered on its own.
- **In the Update.** An Update's last page carries them, at most one per Sport, since the evidence still arrives while an Import runs, worked out from the Thresholds and current Season Plan the Update already read; the API checks each against the contract first and leaves out one that breaks it, logging only where.

## Threshold Tests

A Threshold set long ago that the Athlete's training no longer shows may be far from where they are, so TrainWise offers a Threshold Test in place of one hard session, and changes nothing unless they approve it.

- **When.** `offerThresholdTests` runs on every Update's last page, right after `offerEasierDay`, with the morning's Readiness judgement, so the same Update carries it, its Insight and the Forecast that points at it.
  Most days have nothing stale and nothing waiting, and return before taking the Season Plan's lock.
- **What.** The [Training Engine](../../engine/README.md#offering-a-threshold-test)'s `thresholdTests` decides which Thresholds are stale and where each test goes, and it is drafted with `draftProposal`, so it is checked and built back like any other.
- **At most once in six weeks.** Every Proposal with a `threshold-test` reason drafted in the last 42 days counts as offered for its Sport, approved, declined, still waiting, or withdrawn once its day began, so a test declined or let pass is not offered again in that time; only one withdrawn before its day does not count.
- **Withdrawn.** A waiting test is answered `withdrawn` once its day begins, once its Threshold is no longer stale, as after a new Threshold, a Threshold Proposal or a test that confirmed it, and once another approval leaves it drafted against an earlier Version, when it is offered again against the current one.
  Its ID comes from the Athlete, the Sport, the Version and the day, so an offer made again after another approval is a new Proposal and notifies again, as an easier day does; the Athlete has just used the app to approve, so the second notice is rare and close to the first.
- **Never in the way.** It runs in a savepoint and only logs `threshold test not offered` on a failure, so it never fails the Update.
- **Coach settings.** With preparing Proposals turned off, none is drafted, yet a waiting one that no longer holds is still withdrawn.
- **For the app's flows.** The local API's `draftTestProposal` with `thresholdTest` drafts one in place of the next hard session of the first Sport with a Threshold, stale or not.

## Easier days

On a morning when the Athlete's [Readiness](../wellness/README.md#readiness) says to go easier or easy only and today holds a hard or long Workout, TrainWise offers an easier version of today as a Proposal, and changes nothing unless they approve it, as section 18 of the [product brief](../../../../PRODUCT.md) asks.

- **When.** `offerEasierDay` runs right after Readiness is worked out afresh: on an Update's last page, before the Proposals are read, so the same Update carries it, and when a night arrives from a Provider.
  It never reads the stored Readiness, which may be a moment old.
- **What.** The [Training Engine](../../engine/README.md#an-easier-day)'s `easierDay` makes each hard or long Workout of today easier by the first way that breaks no rule: made easier, shortened, or, as a last resort, swapped with the nearest later easy Workout of its Week on a day that may hold the session.
  It is drafted with `draftProposal`, so it is checked and built back like any other.
- **Why, in its reasons.** `readiness` with the judgement and the day, then Readiness's own reasons with the parts that led to it, such as `off`, `far-off`, `held-off`, `felt-worse` and `rest-if-unwell`, then an `easier-day` for each Workout it changes, saying plainly what it was and what it becomes, and where a swapped session goes, and one for each later long session building back shortens, so a hard or long session is never lost silently.
  Each changed Workout carries `eased-for-readiness`, `shortened-for-readiness` or `swapped-for-readiness` with the judgement, codes a build from before them leaves out rather than saying the Athlete chose it.
  None names an illness.
- **Today only, while nothing today is done.** It changes today, the [exception](#proposals) that lets a change reach today while no Activity has been matched to a Workout of today and today gets no harder.
- **A swapped session done before it synced.** The Workout swapped off today keeps today as the day it came from, as a moved one does, and its `swapped-for-readiness` names the key of the easy one brought onto today as `with`, so an Activity today [matches](../training/README.md#matching-activities-to-workouts) whichever of the two it is closer to, and the easy one is not called missed once the other was done there.
  Only that one counts: the easy one brought onto today names no partner and keeps no day it came from, and a later move replaces any earlier one, so only the newest says where it came from.
- **Drafted again when things change.** Its ID comes from the Athlete, the day, the Version it is drafted against, the judgement and how many were drafted that day before it.
  A waiting one drafted against a Version another approval has since replaced is withdrawn and drafted again.
  When Readiness goes from go easier to easy only while the waiting one still leaves a hard Workout today, it is withdrawn and drafted once more.
  A low morning again after a ready one drafts a new one.
  Once the Athlete approves or declines one, none is drafted again that day.
- **Withdrawn.** A waiting one is answered `withdrawn` once Readiness recovers, once an Activity is matched to a Workout of today, or once its day has passed, the next time Readiness is worked out; approving one after an Activity was matched is refused as `proposal moved on`, or `proposal too late` before it is withdrawn.
- **Never in the way.** Most mornings are ready with nothing waiting, and return before taking the Season Plan's lock.
  It runs in a savepoint and only logs `easier day not offered` on a failure, so it never fails the Update or the sync that called it.
- **Coach settings.** With preparing Proposals turned off in the Athlete's Coach Settings, none is drafted, yet a waiting one that no longer holds is still withdrawn, as for Missed Workouts.

## Missed Workouts

When the Athlete misses a Workout, TrainWise offers to skip it, replace it or reschedule it, and never crams it into the rest of the Week, as section 6 of the [product brief](../../../../PRODUCT.md) asks.

- **When.** The [`training`](../training/README.md#matching-activities-to-workouts) context records `workout missed` once it marks a Workout missed, and `workout no longer missed` once a late Activity or the Athlete's answer covers it.
  Approving any Version, a Draft or a Proposal, records `answer missed workouts` for a real Athlete, since a Proposal waiting against the Version before is no longer offered.
  The jobs Worker hands each to `answerMissedWorkouts`, or for an approval to `answerOpenMissedWorkouts`, which answers every Week with Missed Workouts in the last two Weeks, as the Athlete, through `asRealAthlete`, and records the message handled in the same transaction, so a message delivered twice answers once.
- **One Proposal a Week.** It answers every open Missed Workout of the Week together, in one Proposal, with the [Training Engine](../../engine/README.md#missed-workouts)'s Resolution for each, drafted with `draftProposal`, so it is checked and built back like any other.
  Its reasons are a `missed-workout` for each, naming the Missed Workout's ID as `workout`, so a later answer knows which it answered.
  Its ID comes from the message, and from the Week for an approval, and a Proposal still waiting against the current Version, on days not yet begun, that answers exactly the Week's open Missed Workouts is kept, so the same event twice, or two Workouts marked in one run, drafts one Proposal.
- **Skips alone.** A Proposal always changes the plan, as [`GLOSSARY.md`](../../../../GLOSSARY.md) says of a Resolution, so when every Resolution of the Week is a skip there is none: each Missed Workout quietly gets `skipped`, with `why`, `not-made-up` or `no-room`, kept with it in training and carried in the Update, for the Workout screen and the Coach.
- **Not mobility.** A missed mobility session, which only an Athlete who chose mobility has, is not worth a Proposal, so it is never open and no Resolution is drafted for it; it stays missed on its day.
- **Open.** A Missed Workout is open until a Proposal answering it is approved or declined, or it was quietly skipped, so the Athlete is never asked again about one already answered, and while the current Season Plan holds it; a Draft approved since plans from what the Athlete really did.
- **Not prepared.** While the Athlete turned off preparing Proposals in their [Coach Settings](../athletes/README.md#coach-settings), answering drafts nothing and notes no skip, as `not preparing`, and the Missed Workouts wait as they are; a waiting Proposal that still offers stays, and one that no longer does is still withdrawn, so it can never be approved stale.
  Turning it back on asks for them to be answered.
- **Withdrawn.** Any other waiting Proposal about the Week, such as one with a Workout no longer missed, one against an earlier Version, or one changing a day that has begun, is answered `withdrawn`, but only once its replacement is drafted or nothing is left to propose, so a rejected redraft never leaves the Week without one.
  The phone no longer gets a withdrawn Proposal in an Update; approving one is refused as `proposal moved on`, and declining one changes nothing.

## Forecasts

Each Goal Event's Forecast, how it will likely go today and on its day, which the [Training Engine](../../engine/README.md#forecasting-a-goal-event) works out, is kept current so the phone shows it with no signal and the Coach explains it from the same numbers.

- **Worked out off the request.** `updateForecasts` works out the Forecast of each Goal Event not yet past on the Athlete's today, from their Thresholds and weight, their Activities of the last 252 days, the approved Season Plan and how closely they followed it, and keeps it as that week's.
  The jobs Worker runs it for an `update forecasts` message, as the Athlete through `asRealAthlete`, recording the message handled in the same transaction.
  Matching records one after every run, so a new Activity, a removed one and an approved Version, which matching always follows, each move it; so does measuring once it finds something new, since an easy run is told from a hard one, and a ride's power read, only then; so do a Goal Event added or changed and a Sync that finds the Thresholds changed.
  The hourly run asks for one where the Athlete's day reached 04:00, as for matching, so a new day's is there by their morning, and the nightly run for every real Athlete with a Goal Event from two days before on, so it moves with the days to go even with no time zone.
  Both ask only for an Athlete with no approved Season Plan, since they ask for matching for the others first, and matching asks for the Forecasts.
  A message with a later one for the same Athlete still waiting does nothing, so a burst of Activities, an Import or a night's asks work them out once.
  Working it out is a few reads and the engine, so it never runs on an Update or a Command.
- **A course.** A Goal Event holds its course type, `courseType`, and its total climbing, `climbingMeters`, which with its distance are its course, for a run as for a ride; each is null while the Athlete has not given it, and the climbing outweighs the type in the Forecast.
  A change from a phone that predates it leaves it out, which keeps the course stored, so an older app never forgets one.
  The course shapes only the Forecast, so a Season Plan never redrafts for it: the redraft's comparison of inputs leaves it out, as does every Version stored before it.
- **Races.** An Activity raced counts for every later Forecast, as the [engine](../../engine/README.md#forecasting-a-goal-event) describes: one that carried out a Goal Event's Workout of an approved Season Plan, through the training context's `activitiesDoing`, or one that Intervals.icu marks a race.
  The Activities of the 42 days before each race keep what measuring found in them in the stored input, as recent ones do, since the race is set against them.
- **How closely the plan was followed.** The Workouts the approved Season Plan held in the four weeks before today, a Goal Event's race left out, as [`workoutsPlannedBetween`](#where-things-are) decides them day by day, and how many of them an Activity carried out or stood in for, through the training context's `workoutsDoneBetween`; none due leaves it out.
- **One a week.** Working it out again in the same Monday-to-Sunday week replaces that week's, so the history keeps the last of each week and a Goal Event keeps one row for each week it was forecast, never one for each day.
  Today is the Athlete's own, in the time zone their phone last sent, as for [Proposals](#proposals), and an Activity counts on the day it started there; with no time zone, on its UTC date, which a today furthest east never falls behind.
  A Threshold set after the day, as seeding a past week finds, is left out of that day's.
  A hard [Threshold Test](#threshold-tests) that showed a Threshold where it is counts as setting it that day, so the Forecast no longer calls it old; one after the day is left out the same way.
- **Replayable.** Each keeps the engine version and the input it was worked out from, field by field, with its Season Plan named by the Version, which never changes, so `forecastGoalEvent` gives the same Forecast again.
  Only the Activities the engine counts are copied, and only those of the last 42 days and of the 42 days before a race keep what measuring found, the only ones whose measures it reads, so the input stays small and still gives the same Forecast.
  Each week's row copies its own input, tens of kilobytes for a year of Activities; one input shared by the Athlete's Goal Events would save a row's worth only for an Athlete with several, at the cost of a second table to keep, grant and erase.
- **Its own day.** An Activity on a Goal Event's own day never counts for its own Forecast, so working it out again after the race, as matching asks, keeps the Forecast it was raced against rather than one its own result moved; later Goal Events' Forecasts count the race.
- **Past or deleted.** A Goal Event whose day has passed keeps its last Forecast for `RECAP_DAYS`, a week, so its race is recapped against it, as the [Training Engine](../../engine/README.md#noticing-what-the-athlete-should-know) describes, and then none: the next run after that deletes them.
  Deleting a Goal Event deletes its Forecasts in the same transaction, and a run working them out holds the Goal Events until it commits, so one deleted meanwhile leaves none behind.
- **In the Update.** `forecastsOf` answers each Goal Event's latest Forecast and how it stood at the end of each of the last 104 weeks, read without the inputs.
  The API sends them on an Update's real last page only, as it does Race Weeks, each checked against the contract first.
- **Over the current Phase.** Each also says how the Phase of the current Season Plan holding the Athlete's today moved it, so a Workout's reason can point at what the work so far has bought towards its Goal Event.
  `phaseForecastOf`, in `domain/phase-forecast.ts`, sets the latest week beside the last week kept before the week the Phase began in, since a Phase of a Draft approved mid-week begins mid-week, or the first kept in it for an Athlete who joined during it, whose `day` then says so, and says whether the Phase is built towards that Goal Event, its Anchor, as the Phase's `worked-back-from` or `after-goal-event` reason names it.
  Each range, today and on the day, has `improved` or `slipped` only when each likely time falls outside the other's range, and `held` for any smaller move, since a change inside a Forecast's own uncertainty is no gain or loss it can show.
  It reads only the stored weekly history, so it needs no table of its own, and is null outside every Phase, with nothing to compare in the first week a Forecast is kept.
  Which Goal Event a Workout serves the phone already reads from the Goal Event its `purpose` reason names, the Anchor of its Week.
- **What to work on.** Each also carries its Goal Event's Strong Point and Limiter, which the [Training Engine](../../engine/README.md#strong-point-and-limiter) judges from the same input, with the Weeks of the plan judged before today as [Kept Weeks](#kept-weeks) and each recent Activity's heart-rate drift, which [measuring](../providers/README.md#measuring-activities) finds.
  A Week judged later moves the next Forecast's judgement, as matching asks for the Forecasts after closing it.
- **For the Coach.** Its `forecast` tool reads the same, with only how sure it was and the range on the day for each of the last 12 weeks, so it quotes the stored range rather than working one out, as [`coaching`](../coaching/README.md#tools) describes.
- **Sent to PostHog.** Each Week judged as it closed records a `week closed` message, in the matching's transaction, which the jobs Worker turns into one `week_closed` event carrying only `kept`, as [PostHog](../../../README.md#posthog) describes.
  The Weeks of the Athlete's history that a first judgement reads are never sent, only the Week that just ended, so retention is not skewed by the past.
- **Synthetic Athletes.** No job acts for one, so [seeding](../../simulation/README.md#in-the-local-environment) works theirs out on each start, today and on the same weekday of each of the 23 weeks before, from the season as stored then, so a screen has a history to draw.
  A Goal Event one adds from the phone gets its Forecast at the next seeding.

## Recovery after a race

The day after a goal race is when an Athlete is most likely to stop, so TrainWise has something to say then: a recap of the race, which the [coaching](../coaching/README.md#insights) context raises as an Insight, and recovery sized to the race, as a Proposal the Athlete accepts or declines.

- **Which races.** `racesOf` in `queries/races.ts` finds the Goal Events of the last six weeks whose Workout in an approved Season Plan an Activity carried out, as [matching](../training/README.md#matching-activities-to-workouts) decides, each with how long that Activity took and its last Forecast; a Goal Event raced off the plan, or not raced, has none.
  Only A and B Goal Events get recovery or a recap; a C one is trained through, as the [Training Engine](../../engine/README.md#the-season) plans it.
- **When.** `offerRaceRecovery` runs after the Forecasts are worked out again, in the jobs Worker's `update forecasts` handler, which every matching asks for, so the Proposal is there the day the watch syncs the race.
  It runs in a savepoint and only logs `race recovery not offered` on a failure, so it never undoes the Forecasts.
- **What.** The [Training Engine](../../engine/README.md#recovering-from-a-race)'s `recoverFromRace` makes the days after the race recover from it, sized to how long it took, and the Proposal is drafted with `draftProposal`, so it is checked and built back like any other.
  A later Goal Event and its Taper stay as the Season Plan weighed them, so two close Goal Events keep the Priorities the plan already gave them.
  When the plan already recovers enough, nothing is drafted, since a Proposal always changes the plan.
- **Once.** Its ID comes from the Goal Event's, so the same race offers one Proposal however often matching runs.
  When an approval leaves it stale before the Athlete answered it, it is offered again against the new Version, under an ID naming the one before, as [pain](#pain) is; once the Athlete approved or declined one, it is never offered again.
- **Coach Settings.** With preparing Proposals turned off in the Athlete's [Coach Settings](../athletes/README.md#coach-settings), none is drafted, as for Missed Workouts.

## Kept Weeks

TrainWise measures whether the Athlete keeps training to the plan, not whether they open the app, so each Week is judged once it ends: a [Kept Week](../../../../GLOSSARY.md) or not.
The [Weekly Review](#weekly-review), the retention numbers and the offer of more Availability all read that judgement; nothing else shows it.

- **Kept.** A Week is kept when the Athlete did at least 80% of the Training Load the approved Season Plan held for it, `KEPT_SHARE` in `domain/kept-week.ts`.
  The plan is the one `workoutsPlannedBetween` reads, so the Week as accepted Proposals changed it, not as first planned.
  Only that floor counts: a Week that skips its long run and still reaches 85% is kept, since the Missed Workout's own Proposal answers the skip, and a Week done far over plan is kept too.
  A Goal Event's Workout carries no planned load, so its race counts only in what was done.
- **What counts.** Only the days an approved Season Plan covered, so a plan starting on a Wednesday is judged on its first Week from Wednesday on.
  A day inside an Interruption counts as kept, as a rest day does: neither its plan nor what was done on it counts, so a Week wholly inside one, or with nothing planned, is kept.
  What was done is the Training Load of every Activity on the day it started where the Athlete was, through the training context's `trainingLoadDoneBetween`, but for one the Athlete said was not training.
- **When.** A Week closes at 04:00 on the Monday after it, in the Athlete's [time zone](../athletes/README.md#time-zone), as a Workout is marked missed, so a Sunday-evening session whose watch syncs after midnight still counts.
  With no time zone it closes once its Sunday has ended everywhere, at 16:00 UTC on the Monday.
  The jobs Worker's matching closes them, in the matching's own transaction, so the hourly run at the Athlete's 04:00 closes Sunday's Week, and the nightly run closes it for an Athlete with no time zone.
- **Once.** `closeWeeks` judges every Week closed since the last one judged, and the judgement is kept for good: an Activity that arrives after its Week closed never changes it.
  The first time, it judges every Week an approved Season Plan covered.
- **The Forecasts.** Each judgement also keeps every Goal Event's latest range of today as it stood then, for the [Weekly Review](#weekly-review).
- **The share.** Each judgement keeps the Training Load planned and done it rests on, and `shareDone` divides them, for the offer of [more Availability](#more-availability) after Weeks far above plan; it never leaves TrainWise.
- **Synthetic Athletes.** No job acts for one, so [seeding](../../simulation/README.md#in-the-local-environment) closes theirs on each start, and a [fast-forwarded season](../../simulation/README.md#reading-the-report) closes each Week as matching would.

## Weekly Review

Once a Week is judged, early on Monday, the Athlete gets one look back on it and one look ahead, the [Weekly Review](../../../../GLOSSARY.md), so the habit that brings them back is weekly and needs no nagging.
It is worked out from what is already kept, so it has no table of its own: `weeklyReviewOf` in `domain/weekly-review.ts` reads the Kept Weeks, the stored Forecasts, the current Season Plan and the waiting Proposals that an Update's last page has read anyway.

- **When.** From the moment the Week before this one is judged until the next is, so on Monday before 04:00 there is none, rather than a provisional one that Sunday's Activities could still change.
  A Week no approved Season Plan covered is never judged, so it has no Weekly Review.
- **Looking back.** Whether it was a Kept Week, the Training Load planned and done it was judged on, and how many of the Weeks of the Phase holding it were kept, this one included, counting only Weeks judged.
  How it moved each Goal Event's Forecast compares the range of today as it stood when the Week was judged with the end of the Week before, by the rule [a Phase's move](#forecasts) uses: improved or slipped only when each likely time falls outside the other's range, held otherwise.
  `closeWeeks` keeps each Goal Event's latest range of today on the Kept Week as it judges it, so a Sunday Activity that syncs after midnight but before 04:00 counts, and a Forecast worked out later in the new Week never changes the review once made.
  A Week judged before those ranges were kept falls back to the Forecast stored for the Week itself.
  The range on the day is left out, since it already assumes the plan is followed and so mostly reads held.
  The smaller Wins raised in it, which notified no one, come from the coaching context's `smallerWinsOfWeek`, passed ones too, since a Win holds only a week, but none the Athlete dismissed.
- **Looking ahead.** The Workouts the current Season Plan holds for the Week just begun, and its hardest day, the one with the most planned Training Load.
- **It asks for nothing.** It drafts no Proposal of its own: it names the waiting Proposals that change a day of the Week ahead, which their own reasons drafted, so an unchanged Week asks for no tap.
- **Once.** Its ID comes from the Athlete and the Week, so every Update of that Week carries the same one and the phone notifies of it once, on Monday morning, unless the Athlete turns its switch off in [Coach Settings](../athletes/README.md#coach-settings).

## More Availability

A Week done far over plan still counts as kept, since it can mean two things and neither is the Athlete's fault: they had more time than TrainWise knew, so the plan is wrong, or they overdid it, which the [Fatigue Insight](../../engine/README.md#noticing-what-the-athlete-should-know) watches.
This answers the first: after two Weeks in a row well over plan, TrainWise asks whether they have more time, with a Proposal that raises their Availability to fit what they did.

- **When.** The jobs Worker's matching calls `offerMoreAvailability` right after [closing Weeks](#kept-weeks), in a savepoint that only logs `more availability not offered` on a failure.
  It reads the two Weeks judged last, and only when the newer one is the Week that just ended, so the first look back over history never offers anything for Weeks long gone.
- **The rule.** The [Training Engine](../../engine/README.md#noticing-what-the-athlete-should-know)'s `moreAvailabilityFor` decides: both Weeks, one after the other, done above 120% of their planned Training Load, and Fatigue not rising faster than planned, the Fatigue Insight's own rule, since then the answer is rest, not more time.
  The hours are the time the plan held for each Week scaled by the share of its Training Load done, the smaller of the two, down to the half hour, at most 40; nothing is offered when that is no more than the Athlete's hours now.
- **The Proposal.** Its changes are what the engine plans differently with the raised hours than without them, over the next 4 Weeks, from tomorrow, or from next Monday when the rest of this Week would break a rule, made as a [Scenario's](#scenarios) are, and drafted through `draftProposal`.
  Its reason is `more-availability`, with the hours `from` and `to`, `weekOf`, the newer Week's Monday, and `share`, the smaller share done.
  It is checked under the Athlete's inputs with the raised hours, `inputUnder` in `domain/proposal.ts`, since approving sets them, and stored with them; once the Athlete's own hours move from `from`, it is no longer offered, and approving it is refused as `proposal moved on`.
  An offer that changes nothing, as when the engine's load limit rather than the hours holds the plan back, is never made.
  Preparing Proposals turned off in [Coach Settings](../athletes/README.md#coach-settings) offers none.
- **Once.** Its ID comes from the Athlete and the newer Week's Monday, so two Weeks are offered for at most once, and none is offered while an earlier offer rested on either Week, answered or not, so a declined offer is not made again for the same Weeks.
- **Accepting it** makes the next Version as any Proposal does, and sets the Availability's hours to `to`; since the inputs moved, approving then drafts the whole plan again on top of it, as [After a Proposal](#proposals) describes, so the Training Engine plans the rest of the season for the new hours in a Draft for the Athlete to accept.
- **Declining it** leaves the plan and the hours as they are.
- **The Insight.** While the offer waits, the [`coaching`](../coaching/README.md#insights) context's Update notices a `more-availability` Insight that points at it, unless Fatigue is rising; once it is answered, the Insight passes.

## Sending a Command twice

The app makes a Goal Event's ID, a UUIDv7, on the phone, so every Command names it, and one that arrives twice changes nothing the second time, even before the ledger answers it.

- `addGoalEvent` accepts a Goal Event whose ID the Athlete already has, and keeps what was stored, even when its date has passed since.
  An ID another Athlete has taken is refused as `already exists`, so the phone never shows a Goal Event the API did not keep.
- `changeGoalEvent` sends every detail, so a repeat writes the same values again.
- `removeGoalEvent` deletes the row, so a repeat that reached it would find nothing and be refused; the ledger answers it first, with the answer the first one got.

The ledger of handled Commands in the `sync` context stops the same Command running twice.
It does not order changes from different phones: a change made on one phone that arrives after a newer one made on another overwrites it.
For now TrainWise assumes one phone per Athlete, whose outbox sends its Commands in the order they were made.

## Where things are

- **Use cases.** `addGoalEvent`, `changeGoalEvent` and `removeGoalEvent`, in `app/goal-events.ts`, each answering accepted, or refused with one of `goal event in the past`, `goal event too far ahead`, `stretch target not harder`, `goal event not found` or `too many goal events`, and a sentence for the Athlete.
  A Goal Event another Athlete owns is `goal event not found`, the same as one that does not exist.
  `index.ts` exports them as `planningCommands`, the handlers the API's registry runs in each Command's transaction.
- **Reading.** `goalEventsOf` answers the Athlete's Goal Events, soonest first.
  An Update sends them all on every page, and the phone replaces its own with them, so a removed one simply drops out.
- **Use cases for Season Plans.** `draftSeasonPlan`, `redraftSeasonPlan`, `approveSeasonPlan` and `declineSeasonPlan`, in `app/season-plans.ts`; the rules for a stale Draft are `whyNotApprovable` in `domain/season-plan.ts`.
- **Use cases for Proposals.** `draftProposal`, `approveProposal` and `declineProposal`, in `app/proposals.ts`, and `workoutOptions` and `chooseWorkoutOption` in `app/workout-options.ts`; making the changes to a plan is `applyChanges` in `domain/proposal.ts`.
- **Scenarios.** `exploreScenario` and `proposeScenario`, in `app/scenarios.ts`, with the difference a what-if makes and the comparison in `domain/scenario.ts`.
- **Pain.** `reportPain`, in `app/pain.ts`, with the Pain Report and its Proposal's ID in `domain/pain.ts`.
- **Threshold Proposals.** `thresholdProposals` and `answerThresholdProposal`, in `app/threshold-proposals.ts`, with the ID, what an answer covers and the Workouts a Threshold sets in `domain/threshold-proposal.ts`.
- **Easier days.** `offerEasierDay`, in `app/easier-day.ts`, with its ID from `easierDayIdOf` in `domain/proposal.ts`.
- **Missed Workouts.** `answerMissedWorkouts` and `answerOpenMissedWorkouts`, in `app/missed-workouts.ts`, which read them through the training context's `missedWorkoutsOf` and note a quiet skip through its `noteMissedWorkout`.
  `adapters/plan-input.ts` copies the athletes, training and planning records onto the engine's own input, field by field.
- **More Availability.** `offerMoreAvailability`, in `app/more-availability.ts`, with its ID from `moreAvailabilityIdOf` and the raised hours from `hoursRaised` and `inputUnder` in `domain/proposal.ts`.
- **Races.** `offerRaceRecovery`, in `app/race-recovery.ts`, with its Proposal's ID from `recoveryProposalIdOf` in `domain/goal-event.ts`, and `racesOf` in `queries/races.ts`, which the coaching context reads for its Insights.
- **Kept Weeks.** `closeWeeks`, in `app/kept-weeks.ts`, with the judgement and when a Week closes in `domain/kept-week.ts`, what it keeps in `adapters/kept-weeks-postgres.ts`, and `keptWeeksOf`, every Week judged, in `queries/kept-weeks.ts`.
- **Weekly Review.** `weeklyReviewOf`, in `domain/weekly-review.ts`, read through `index.ts` with the Week ahead from `workoutsPlannedBetween`.
- **Forecasts.** `updateForecasts`, in `app/forecasts.ts`, with the engine's input made in `domain/forecast.ts`, what it reads in `adapters/forecasts-postgres.ts`, and `forecastsOf`, the latest, the weekly history and how the current Phase moved it, through `phaseForecastOf` in `domain/phase-forecast.ts`, in `queries/forecasts.ts`.
- **Workouts.** `workoutsPlannedBetween` answers the days between two dates that an approved Season Plan covers, each with its Workouts, for [matching](../training/README.md#matching-activities-to-workouts) in the `training` context.
  `daysPlannedBetween` answers the same days with each Workout's key, for approving a Draft.
  `checkInDayOf` answers what deciding a [Check-in](../wellness/README.md#check-ins) reads of a day besides Readiness: the kind of each Workout the approved Season Plan has that day, from the same Version `workoutsPlannedBetween` reads, the Interruptions and the Pain Reports of the four weeks before.
  The Version approved last decides every day from its first on, and no day after its last; a day before it keeps the Version that decided it then, so approving a Draft leaves the days before its first as they were planned, and [keeps the days from its first up to today](#season-plans) too.
  The Training Engine names no Workout, so `keyedWorkoutsOf` gives each a key, its day and its place among that day's runs and rides, such as `2026-12-09/0`, a race by its Goal Event, `2026-12-09/race-{id}`, and strength by its place among that day's strength sessions, `2026-12-09/strength-0`.
  Its ID, `workoutIdOf`, is made from the Athlete and that key, the same key [sending Workouts](../providers/README.md#sending-workouts-to-the-watch) uses, so a new Version keeps the ID of a Workout on the same day and place, and an answer naming it still does.
  Each repeat of a set of intervals is a step of its own, with a recovery only between repeats, and each step carries its planned Training Load.
  A Version drafted before engine 1.3.0 holds a strength Workout's Exercises as text, so read them with the engine's `exercisesOf`, which answers null for those.
- **Tables.** `planning.goal_events`, in the context's own `planning` schema, under [row-level security](../../../README.md#row-level-security).
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  The API may read, add, change and delete a Goal Event, but never change its ID, Athlete or creation time.
  The nightly run's query across athletes reads, as `trainwise_jobs`, only a Goal Event's Athlete and date, to ask for [Forecasts](#forecasts).
- **Season Plan tables.** `planning.season_plan_versions`, one row per Version, `planning.season_plan_approvals`, one row per approval, keyed by the Version, and `planning.season_plan_declines`, one row per declined Draft, keyed by it.
  The API may only read and add rows to either, never change or delete one, so a Version stays as it was made.
  An approval's foreign key names the Version and its Athlete together, since a foreign key check reads past row-level security.
  A job reads neither across athletes; it drafts as the Athlete, so `trainwise_jobs` holds nothing on them.
  Erasing an account deletes the Athlete's rows from both as `trainwise_erasure`, approvals first because of that foreign key.
  `engine_input` copies personal data, Goal Events, Availability, Interruptions with their type, dates, Restriction and Sports Still Possible, Thresholds and Zones and daily Training Load, so these rows hold it even once the records they copied are gone.
- **Forecast table.** `planning.forecasts`, one row per Goal Event per week, keyed by the Athlete, the Goal Event and the week's Monday, with the day it was worked out for, the engine version, the input, the Version it read and the Forecast; a check keeps the day in its week.
  The API may read, add and delete one, and replace a week's Forecast, its day, input and Version, but never change its Athlete, Goal Event or week.
  Its Goal Event is a plain ID with no foreign key, so deleting one deletes its Forecasts in the open, under the same grants.
  `trainwise_jobs` reads nothing of it.
  Erasing an account deletes the Athlete's rows as `trainwise_erasure`.
  Its input copies Thresholds and each Activity's day, duration, distance, Training Load and recent measures, so it holds personal data like a Version's.
- **Kept Week table.** `planning.kept_weeks`, one row per Week judged, keyed by the Athlete and the Week's Monday, with whether it was kept and the Training Load planned and done; a check keeps the day a Monday.
  The API may only read and add one, never change or delete it, so a judgement stays as it was made.
  `trainwise_jobs` reads nothing of it.
  Erasing an account deletes the Athlete's rows as `trainwise_erasure`.
- **Pain Report table.** `planning.pain_reports`, one row per Pain Report; the API may only read and add one, never change or delete it, and no job reads it across athletes.
  Erasing an account deletes them as `trainwise_erasure`.
- **Proposal tables.** `planning.proposals`, one row per Proposal, and `planning.proposal_answers`, one row per approval, decline or withdrawal, with the Version an approval made.
  The API may only read and add rows to either, as for Versions, and their foreign keys name the Athlete too.
  Erasing an account deletes answers, then Proposals, before the Versions they name; `engine_input` copies the same personal data as a Version's.
- **Threshold Proposal answer table.** `planning.threshold_proposal_answers`, one row per answer, with the Threshold, the values, the day of its newest evidence, the engine version and the input it was worked out from, so the decision can be replayed; the API may only read and add one, and no job reads it across athletes.
  Erasing an account deletes them as `trainwise_erasure`; `engine_input` copies the Thresholds and Zones and what measuring found in the Activities.
- **Entry points.** `index.ts` exports `planningCommands`, its Command handlers, `reportPain`, `answerMissedWorkouts`, `answerOpenMissedWorkouts`, `draftProposal`, `offerEasierDay`, `proposalsOf`, `recentPainReportsOf`, the last four weeks of Pain Reports that Updates carry to the phone, `thresholdProposalsOf`, `workoutOptionsOf`, `lastPageOf` and `raceWeekNear`, `redraftSeasonPlan`, `redraftForHistory`, `updateForecasts`, `closeWeeks` and `offerMoreAvailability` for the jobs Worker, `forecastsOf`, `keptWeeksOf`, `weeklyReviewOf`, `planningOfRange`, planning's part of the [Export](../../../README.md#export-tokens), in `queries/export.ts`, which only reads: each Week judged with its Weekly Review's look back, worked out by `weeklyReviewOf`'s rule against the current Season Plan's Phases, every Proposal drafted in the range with the Workouts it found in the Version it was drafted against and its answer, the Threshold Proposal answers, and each Goal Event's weekly Forecasts, the `WeeklyReview` type, the `KeptWeek` type with `KEPT_SHARE` and `shareDone`, `athletesWithGoalEventsFrom`, `goalEventsOf`, `currentSeasonPlanOf`, `seasonPlansOf`, the current Season Plan with when it was approved and the newest Draft, which Updates carry to the phone, `workoutsPlannedBetween`, `checkInDayOf`, `workoutIdOf`, the `GoalEvent` and `SeasonPlanVersion` types, and `planningEraser`, which deletes every Goal Event, Forecast, Kept Week, Pain Report, Season Plan Version, Proposal, approval and answer to a Threshold Proposal of an Athlete whose account is erased, as [erasing an account](../../erasure/README.md) describes.
  For the [support console](../../console/README.md#the-checks) it exports `planStandingOf`, the same current Version and waiting Draft as `seasonPlansOf`, by their dates alone.
- **Tests.** `app/season-plans.spec.ts` covers drafting, drafting again and every refusal with an in-memory adapter, and `app/proposals.spec.ts` the same for Proposals, `app/workout-options.spec.ts` the Workout Options and choosing one, `app/pain.spec.ts` Pain Reports, `app/threshold-proposals.spec.ts` answering a Threshold Proposal and asking again, `app/missed-workouts.spec.ts` Missed Workouts, `app/easier-day.spec.ts` easier days, `domain/proposal.spec.ts` the keys and days changes keep, and `domain/phase-forecast.spec.ts` how the current Phase moved a Forecast; `domain/kept-week.spec.ts` when a Week closes, `kept-weeks.integration.spec.ts` judging Weeks at 85%, at 70%, inside an Interruption and far over plan, and one whose Activity arrives after it closed; `row-level-security.integration.spec.ts` covers the tables and `season-plans.integration.spec.ts` their order; `tests/scenarios/proposals.integration.spec.ts` approving, refusing and reading a Proposal through the API; `tests/scenarios/workout-options.integration.spec.ts` reading and choosing a Workout Option; `tests/scenarios/race-week.integration.spec.ts` a Race Week reaching the phone; `tests/scenarios/phase-forecasts.integration.spec.ts` how the current Phase moved each Goal Event's Forecast reaching the phone, improved, held and slipped; `tests/scenarios/pain.integration.spec.ts` reporting pain; `tests/scenarios/draft-keeps-today.integration.spec.ts` approving a Draft keeping today's Workout and its match, and `tests/scenarios/draft-keeps-today-targets.integration.spec.ts` the kept run's paces and the new Threshold's, the same on the phone as on the watch; `tests/scenarios/more-availability.integration.spec.ts` more Availability offered after two Weeks well over plan, accepted and declined; `tests/scenarios/easier-day.integration.spec.ts` an easier day offered, approved, declined and withdrawn, and `tests/scenarios/easier-day-night.integration.spec.ts` one offered when the night arrives; `tests/scenarios/threshold-proposals.integration.spec.ts` proposing, approving and declining a Threshold for the rising and steady Synthetic Athletes; `tests/scenarios/missed-workouts.integration.spec.ts` withdrawing a Proposal once its Workout is no longer missed; `tests/scenarios/season-plan-*.integration.spec.ts` cover the Commands, replaying a stored Version, setting up a first Season Plan, a Draft after time off changes, the delay, delivering a message twice or after a later one died, and Synthetic Athletes, with their helpers in `tests/season-plans.ts`.
