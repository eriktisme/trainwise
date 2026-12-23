# Planning

What each Athlete is training for, and the plan that gets them there: it keeps their Goal Events, such as a marathon or a long sportive, and every Version of the Season Plan built backwards from them.

The plan changes only when the Athlete says so.
TrainWise offers each change, such as after a Missed Workout, low Readiness or reported pain, and waits for them to accept or decline it.
It also keeps what the plan is measured by: each Goal Event's Forecast, and whether each Week was kept.

The words are in [`GLOSSARY.md`](../../../../GLOSSARY.md), what each [Command](../../../../packages/contracts/src/commands.ts) and [Update](../../../../packages/contracts/src/updates.ts) carries is in `@repo/contracts`, and what is planned, eased or forecast is worked out by the [Training Engine](../../engine/README.md).
This context decides when the engine is asked, what is offered, and what is kept.

## Where to start

| To change                                                   | Start at                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| What another context or a Worker may call, and the Commands | `index.ts`                                                                                                                                  |
| What a Goal Event may be                                    | `domain/goal-event.ts`                                                                                                                      |
| Drafting, approving and declining a Season Plan             | `app/season-plans.ts` and `domain/season-plan.ts`                                                                                           |
| What the engine plans from                                  | `adapters/plan-input.ts`                                                                                                                    |
| Drafting, checking and approving any Proposal               | `app/proposals.ts` and `domain/proposal.ts`                                                                                                 |
| Changing a Workout by hand or through the Coach             | `app/workout-options.ts`                                                                                                                    |
| Changing a strength Workout's exercises                     | `app/exercise-edits.ts` by hand, `app/exercise-changes.ts` through the Coach                                                                |
| When a Proposal is offered                                  | `app/pain.ts`, `app/easier-day.ts`, `app/missed-workouts.ts`, `app/threshold-test.ts`, `app/race-recovery.ts` or `app/more-availability.ts` |
| Forecasts, Kept Weeks and the Weekly Review                 | `app/forecasts.ts`, `app/kept-weeks.ts` and `domain/weekly-review.ts`                                                                       |
| Which Version plans a day, and a Workout's key and ID       | `domain/workouts.ts`                                                                                                                        |
| What is stored, and why                                     | `adapters/tables.ts`                                                                                                                        |

## The rules

- **More than one A.** An Athlete may have several Goal Events with Priority A.
  When two compete for the same training, the Season Plan says so and shows the trade-off, rather than the Athlete being stopped from adding the second.
- **No date in the past, and none more than two years ahead.** Each is judged by when the Athlete made the change on the phone, so one made offline is not refused for arriving late.
  Test: `judges the date on the day the Athlete made the change, offline`.
- **Too far ahead is a refusal**, never a plan that reaches only part of the way and grows later.
- **Running and cycling only.** Strength and mobility have no Goal Events to train towards.
- **Two kinds of Target**: finishing, and finishing within a time.
  A pace, a power or a place is left out until a Goal Event needs one.
- **An older app never clears what it does not know.** A field added to a Goal Event later is optional, and a change that leaves it out keeps what is stored.
  Test: `keeps a course when an older phone leaves it out`.
- **A removed Goal Event is deleted**, with every detail and its Forecasts, since what an Athlete trains for can say more about them than they meant to keep.
- **A Command that arrives twice changes nothing the second time.** The phone names each thing it makes with an ID of its own, and the ledger in [`sync`](../sync/README.md) answers a repeat.
- **One phone per Athlete is assumed.** Its outbox sends Commands in the order they were made, but nothing orders changes from two phones: one that arrives later overwrites a newer one made on the other.

## Season Plans

The Season Plan is the promise that the Athlete stays in control: it changes only when they accept a change.
So it is kept as Versions, and the current Season Plan is the Version approved last.

- **A Version is never changed or deleted**, one nobody approved included.
  It holds the engine's version, the whole input and the plan, so any decision can be replayed.
- **What a Version holds outlives its source.** The stored inputs of Versions, Proposals, Forecasts and Threshold Proposal answers copy personal data, such as Interruptions and Thresholds, and keep it after the record they copied is gone.
  Only [erasing the account](../../erasure/README.md) deletes it.
- **A begun day stays.** Accepting a Draft never changes a day before the Athlete's today, nor today once they trained on it, since the Workout there may be done and not yet matched.
  Test: `keeps today's Workout and the Activity matched to it`.
- **Until they trained, today only gets easier.** The Draft reaches today as a Proposal may, so time off from today takes effect at once, and today never holds more than it did.
  A session done but not yet synced from the watch is the one case it cannot see.
  Test: `takes a Draft that leaves today out or eases it, and never one that makes it harder`.
- **A later Workout already done stays too**, such as one moved off today, or the Athlete would be asked to do it twice.
  Test: `keeps a later day whole when a Workout on it was done, as one an Activity replaced`.
- **For example**, the Athlete adds time off from today this morning and accepts the Draft that follows.
  If they have not run yet, today's run leaves the plan; if they already ran, it stays, and only later days change.
- **Keeping a day makes a new Version.** A Version never changes, so when the Draft planned a kept day differently, TrainWise stores a second one, the Draft with those days put back, and approves that instead.
  Its `kept_until` says up to which day it holds the Athlete's own days.
- **Pain can still ease a kept today.** Accepting a Draft leaves a waiting pain Proposal stale, so it is offered again against the new Version, as [Pain](#pain) describes.
- **The phone keeps the same days, but always today too.** Accepting on the phone applies the rule there, as `daysKept` in the app, so it works offline.
  It keeps today as the current plan has it even when the server lets the Draft ease or empty it, and shows the server's today once the next Update brings the Version approved.
  A change to the rule here needs one there.
- **The plan keeps its past.** A Draft starts on today, so what shows the Athlete their plan reads `seasonPlanWithPastOf` or `seasonPlansOf`, which put the earlier days back.
  A change to the plan is still made to the Version itself.
- **Accepting catches up.** When the inputs moved on while the Draft waited, or the Athlete's recovery Week rhythm did, accepting drafts again on top at once.
  Test: `keeps the recovery Week rhythm of the Weeks trained when a Draft bringing a race earlier is approved weeks late`.
- **A stale Draft is refused**, never applied: one drafted before another Version was approved, or before a newer Draft.
- **Declining keeps the plan and what was entered.** A Goal Event the Athlete added stays saved, and "Not in your plan" lists it, so nothing is left out without them seeing it.
- **A decline stands until a change of the Athlete's own.** Neither a synced Activity nor an accepted Proposal offers the declined change again; their next change does, with the declined one in it.
  Test: `offers nothing again for a synced Activity or an undone change, and drafts it with the next change`.
- **A first plan has no Decline**, since there is no plan to keep.
- **A Workout is named by its day and place on it**, so a new Version that plans the same place keeps its ID, and with it the watch event, the Hevy routine and the match.
  One moved to another day gets a new ID, and no change renumbers the rest.
  Test: `keep their ID in a new Version that plans the same day and place, the one Intervals.icu is sent`.
- **An accepted plan reaches the watch.** Approving any Version of a real Athlete asks, in its own transaction, for their Workouts to be [sent](../providers/README.md#sending-workouts-to-the-watch), matched and any Missed Workouts answered again.

### Drafts after a change

The Athlete often changes several things at once, such as their time off and then its last day, and each change should not leave a Draft of its own.

- **What drafts again.** A change to a Goal Event, the Availability, the Chosen Sports, an Interruption or a liked or avoided exercise, a Pain Report, and a Sync that finds the Thresholds changed.
  Each records a `season plan inputs changed` message.
- **A burst makes one Draft.** The jobs Worker waits `SEASON_PLAN_DRAFT_DELAY_SECONDS` before it handles the message, 120 seconds deployed and 2 locally, and does nothing when a later one was recorded.
  Test: `makes one Draft, from the last of them, even when it lasts longer than the wait`.
- **When the last message of a burst dies** after the ones before it were handled, the burst makes no Draft.
  The dead letter is reported to Sentry, and the next change drafts.
- **Never the first plan.** An Athlete without any Version asks for their first themselves.
- **A waiting Draft is not pushed aside for nothing.** It drafts only when the inputs differ from those the newest Version was drafted from, so the Draft the phone asks for right after a change stays the one to accept.
- **Inputs are compared, never times**, so a change committed while an approval was under way is still drafted.
  Test: `is still drafted, though the approved Version is stored after it`.
- **Neither the days passing nor a new engine version drafts.** The next Draft a change makes is drafted by the new engine.
- **Each Activity counts on its own day where the Athlete was**, not its UTC day.

An integration spec that never sends a burst can set the delay to 0 with the `seasonPlanDraftDelaySeconds` setting of `startTestEnvironment`.

### A late Activity

A watch may sync a run after a plan starting later was drafted, such as Tuesday's run on Wednesday.
Its load belongs in that plan's history, and reaches it only through a Draft the Athlete accepts.

- **With no Draft waiting**, matching asks for a redraft when it stored or removed an Activity from before the newest Version's first day.
  Test: `brings an Activity synced late into an approved Version, with no Draft waiting`.
- **With a Draft waiting**, nothing is asked, so the Draft the Athlete has not answered is never pushed aside; accepting it drafts again on top.
  Test: `drafts on top of the Draft approved when an Activity synced late while it waited`.
- **A first plan accepted before the history import ends** catches up the same way, with each page imported.
- **It sends no Notification**, since a Draft is none.
- **Kept Weeks stay as judged**, while a Missed Workout is no longer missed once its Activity is matched.

## Proposals

A Draft makes the whole Season Plan again; a Proposal changes part of it, and waits for the Athlete's approval.
Every adaptation to what happened is one, so nothing below changes the plan by itself.

- **One path.** `draftProposal` drafts every Proposal, so each is checked by the engine under the Athlete's inputs as they are now, and later Weeks build back gradually when load was taken away.
  One that breaks a rule is never stored, so never offered.
  Test: `that the Training Engine rejects is never offered`.
- **The phone never sends changes of its own.** Its Commands name what the engine should make, such as a [Workout Option](#workout-options) or a [Scenario](#scenarios), and approve or decline what is offered.
- **A begun day is never changed.** No Proposal reaches a day before the Athlete's today, nor today once an Activity stands in for one of its Workouts.
- **Until then, a Proposal may reach today only to make it easier.** Today's Workout may leave or be eased in place, only an easy one may arrive, today's Training Load and minutes never grow, and a Goal Event stays.
  Test: `reach today while nothing today is done, only to make it easier`.
- **A Workout moved off today remembers the day it left**, because an Activity not yet synced is invisible here.
  [Matching](../training/README.md#matching-activities-to-workouts) then still finds it, and the later day does not plan it twice.
- **Approving checks again.** It makes the next Version with exactly the Proposal's changes, or refuses one drafted against an earlier Version, one that now breaks a rule, and one for a begun day.
  Test: `is refused, never applied, once another Version was approved after it was drafted, or once its day has begun`.
- **A stale Proposal is drafted again only by what drafted it**, since only that knows what to change.
- **No change of the Athlete's is lost.** When a Draft was waiting, or the inputs moved on, approving a Proposal drafts the whole plan again on top of the new Version.
  That Draft makes the plan afresh, without the Proposal's changes.
  Test: `once approved after the inputs changed, drafts the plan again on top of it, so the change is never lost`.
- **A Version made by a Proposal is not `planSeason(input)`.** It replays as the Version it was drafted against with the Proposal's changes.
- **A changed Week keeps only the reasons that still hold.** Those saying what it aims for stay, and those saying what it holds go, so the phone never shows one the change made false.
  Test: `leave no Week saying what it held before them`.
- **Only what can still be accepted reaches the phone.** A Proposal that approving would refuse is left out of the Update.

The local API alone accepts Commands that skip these rules, such as `planTestWorkoutToday`, so the app's Maestro flows can walk a Proposal, a race or a Weekly Review on any day; `LOCAL_ONLY` in `workers/api/src/commands.ts` lists them.

## Workout Options

When a Workout does not fit the day, the Athlete can move it, swap it, put it beside another, shorten it or make it easier.
TrainWise offers only what the [Training Engine](../../engine/README.md#changing-a-workout-by-hand) checked, and says why each other day is refused, with no signal needed.

- **By hand, it is made at once.** The Athlete chose it and the engine checked it, so there is nothing to accept; it is kept as a Proposal marked as their own, so the history of changes stays whole.
  Test: `applies a swap at once with no Proposal to accept, keeps it as the Athlete’s own, and Undo puts both back`.
- **The plan may have moved on.** A change the plan now refuses is answered with the rule it would break, and the phone puts it back; Undo is refused once the plan no longer holds what the change made.
- **The Coach's options are narrower.** They stay inside the Workout's Week and wait for approval like any Proposal.
- **Into time off, only on the Athlete's word.** Once they tell the Coach they can train on a day of their time off, one Proposal moves the Workout there and takes that day out of the time off.
  Every other rule still holds under the shortened time off, and the phone's own options never offer it.
  Test: `moves a Workout into time off only once the Athlete says they can train that day, taking it out of the time off on approval`.
- **It leaves no Draft waiting**, since a Draft made afresh would undo the move the Athlete just accepted.

## Changing a strength Workout's Exercises

The Coach can swap, add or take out exercises in one strength session when the Athlete asks, as a Proposal.
The [engine](../../engine/README.md#changing-one-workouts-exercises) sizes each new one, and the Workout keeps its day, minutes and Training Load.
It keeps its ID too, so once approved its Hevy routine is updated in place.

## Changing a strength Workout by hand

An Athlete with Hevy can change a strength Workout's exercises themselves, offline: sets and reps, a swap from their [Exercise List](../providers/README.md#the-athletes-exercise-list), and the order.
The phone and the API check it by the same rules, in [`@repo/strength`](../../../../packages/strength/README.md), so a change that would be refused never shows.

- **Not a Proposal and not a Version.** The Athlete made it, so it waits for nobody.
  It lies over the planned Workout when that is read, only while the current plan still plans the exercises it was made from; a Draft that plans them otherwise drops it.
- **Refused whole, never trimmed**, and the phone says why.
  Test: `refuses more load than the Week’s limit allows, never less`.

## Liking and avoiding exercises

An Athlete with Hevy can like or avoid exercises of their Exercise List, so their strength sessions hold what they enjoy and never what they hate.

- **Kept, not deleted, while Hevy is disconnected.** They plan nothing until it is connected again.
- **Many marks make one Draft**, since each waits as any [change](#drafts-after-a-change) does.
- **The Coach knows them**, through its `hevy_exercises` tool.

## Scenarios

The Athlete can ask "what if?" about their season and see what would change, without anything changing in their real plan, as section 15.2 of the [product brief](../../../../PRODUCT.md) asks.

- **Nothing is stored or sent.** Asked again, a Scenario is worked out again from the plan as it is then, since that is cheap and the plan moves on.
  Test: `is explored for %s under %s, and the Season Plan, its inputs and its Proposals stay as they were`.
- **It shows only the what-if's own effect.** The engine plans the season with the change and without it, and only the difference goes onto the current plan, so an earlier Proposal is not undone.
- **Today stays as planned**, since it may already be on the watch or done.
- **One that would break a rule is refused**, with each rule and day, rather than shown.
- **What it shows is what its Proposal makes.**
  Test: `made a Proposal and approved, gives exactly the plan it showed`.
- **A Scenario's Proposal changes the plan, never the Athlete's settings.** So a what-if past their Availability cannot become one.
- **One over a whole season is often too large for a Proposal.** Until it can become a Draft, which is not built yet ([#289](https://github.com/eriktisme/trainwise/issues/289)), the Athlete changes the setting itself, which drafts the whole plan.

## Race Week

In the week before an A or B Goal Event the Athlete gets their Race Week: how to pace it, what is left of the Taper and a Fuelling Checklist, which the [Training Engine](../../engine/README.md#race-week) works out.
It is not stored: each Update works it out again, so a changed Target, Threshold or Pain Report shows at once.

## Pain

When the Athlete says something hurts, TrainWise stops pushing: it offers a Proposal that takes what is hard or painful out of the coming days, says to see a professional when it may matter, and never names a diagnosis, as section 7 of the [product brief](../../../../PRODUCT.md) asks.

- **One way in.** Everything that hears pain hands it to `reportPain` in `index.ts`: the `reportPain` Command, "it hurt" to an [Activity Question](../training/README.md#activity-questions), soreness that hurts in a Check-in, and what the [Coach](../coaching/README.md) heard.
  The Coach only drafts a Pain Report, held with its answer; no Pain Report is kept, and nothing is eased, until the Athlete confirms it in the app.
- **No model decides what is safe.** The [engine's rule](../../engine/README.md#pain) turns a report into a Restriction, by fixed choices.
- **When it stops training.** Severe pain, pain that changes how they move, pain in the chest and pain that lasts a week stop it and say to see a professional, in fixed words that name no condition.
  Test: `says to stop and see a professional for severe pain, pain that changes how they move, in the chest, or that lasts a week`.
- **Only closed choices are kept**: where, how much, and whether it changes how they move, with no words of their own, since it is health data.
  It is kept apart from every Activity.
- **The report is always kept**, even with no plan to ease, so the next plan honours it.
  Test: `keeps the report without a Season Plan to ease, so later plans still honour it`.
- **Every later plan honours it.** Each Draft and Proposal is planned under the same Restriction, and no Goal Event or Target loosens it.
  Test: `keeps its Restriction in every later plan, and keeps a Goal Event inside it for the Athlete to confirm`.
- **Reported again, it lasts longer**, and is never lifted.
  Test: `lengthens a Restriction when pain is reported again, and never lifts it`.
- **It waits for approval too.** Nothing in the plan changes until the Athlete accepts it.
- **With preparing Proposals off, it is still offered**, since the Athlete reported the pain.
- **It can ease today**, while no Activity stands in for one of today's Workouts: eased in place or taken out, never made harder.
  A Goal Event today stays, marked for the Athlete to confirm.
  Test: `keeps a race on today, only marked for the Athlete to confirm, and never lets it leave`.
- **Offered again after any change to the plan**, fitted to it, since a new Version leaves it stale.
  A report that had nothing to ease until then gets its first offer.
  A Draft under the same Restriction may wait beside it, and either eases those days.
  Test: `is offered again after each change by hand, though the Draft it caused was declined, and never once it was declined itself`.

## Threshold Proposals

Every Workout's targets are set from the Athlete's Thresholds, so when their fitness moves the Thresholds should follow, but never from one good day, and never without the Athlete.
When recent Activities show a Threshold has likely moved, TrainWise proposes the new value with the Activities that show it.
The [engine](../../engine/README.md#spotting-a-moved-threshold) spots it.

- **Two sessions on one of the Athlete's days count as one day**, and a late evening run on its own day.
  Test: `counts two rides on one of a Sydney Athlete’s days as one day, though they fall on two UTC days`.
- **It is not stored.** Each is worked out again from the records as they are, so one that new Activities change or a new Threshold settles simply stops being offered; only the answer is kept.
- **Approving changes no Threshold.** TrainWise only follows the ones set at Intervals.icu, as [`athletes`](../athletes/README.md#thresholds-and-zones) holds it, so the app tells the Athlete to change it there.
  The next Sync brings it back, and drafts the plan again.
- **Once answered, one more good day never brings it back.** It takes as many later days as proposing it did.
  Test: `asks again after a decline only once as many newer days show the move as it took to propose it`.
- **A Threshold Test decides alone**, when it was completed, since it is an all-out effort under a set protocol.
  One cut short, or an Activity the Athlete said replaced it, counts as any other.
- **With preparing Proposals off**, in the [Coach Settings](../athletes/README.md#coach-settings), new evidence offers none, and one already offered stays.
  Test: `keeps one already offered after the Athlete turned off preparing Proposals`.

## Threshold Tests

A Threshold set long ago that training no longer shows may be far from where the Athlete is.
So TrainWise offers a [Threshold Test](../../engine/README.md#offering-a-threshold-test) in place of one hard session, as a Proposal.

- **Declined or let pass, it is not offered again for six weeks.** Only one withdrawn before its day does not count.
  Test: `withdraws a test left unanswered once its day begins, and offers none again in six weeks`.
- **Withdrawn when it no longer holds**: its day began, its Threshold is no longer stale, or another Version was approved, when it is offered again against that one.
- **It never fails the Update** that offers it: a failure is only logged.
- **With preparing Proposals off**, none is drafted, and a waiting one that no longer holds is still withdrawn.

## Easier days

On a morning when the Athlete's [Readiness](../wellness/README.md#readiness) is low and today holds a hard or long Workout, TrainWise offers an [easier version of today](../../engine/README.md#an-easier-day), as section 18 of the [product brief](../../../../PRODUCT.md) asks.
Nothing changes unless they accept it.

- **From fresh Readiness only.** It is offered right after Readiness is worked out, on an Update or when a night arrives, and never from the stored one, which may be out of date.
- **Today only, while nothing today is done**, and today never gets harder.
  Test: `never leaves a hard Workout under easy only, nor makes today harder, on any hard or long day of any season`.
- **Eased first, then shortened, swapped last.** The Athlete is told what each Workout was, what it becomes and where a swapped session goes, so a hard session is never lost silently.
- **Its reasons never name an illness.** They say which parts of Readiness were off, and to rest if unwell.
- **Once answered, it is not offered again that day.**
- **Withdrawn when it no longer holds**: Readiness recovered, something today was done, or the day passed.
  Test: `leaves the Workout as planned when declined, and is withdrawn once an Activity carries out today’s Workout`.
- **A swapped session done before the swap synced still counts.** The Workout names the one brought in for it, so matching finds either and calls neither missed.
- **It never fails the Update or the Sync** that offers it: a failure is only logged.
- **With preparing Proposals off**, none is drafted, and a waiting one that no longer holds is still withdrawn.

## Missed Workouts

When the Athlete misses a Workout, TrainWise offers to skip it, replace it or reschedule it, and never crams it into the rest of the Week, as section 6 of the [product brief](../../../../PRODUCT.md) asks.
The [engine](../../engine/README.md#missed-workouts) picks which.
Test: `of the %s season, every fourth one missed, never adds load or time to the rest of its Week, nor a session to a day`.

- **When.** [Training](../training/README.md#matching-activities-to-workouts) says when a Workout is missed or no longer missed, and every approval asks again, since a Proposal against the Version before is stale.
- **One Proposal a Week**, answering all its Missed Workouts together.
- **Skips alone need no answer.** When nothing would change the plan, each is quietly marked skipped, with why, on the Workout.
  Test: ``quietly get `skipped` when none of them changes the plan, and are not answered again``.
- **Mobility is never made up.** A missed mobility session is not worth a Proposal, and stays missed.
- **Never asked twice.** One the Athlete approved or declined, or that was skipped, is settled.
  Test: `are never answered again once the Athlete declined the Proposal answering them`.
- **Withdrawn once it no longer fits**, such as when a late Activity arrives, but only after its replacement is drafted or nothing is left to propose, so the Week is never left without one.
  Test: `keep the waiting Proposal when its replacement could not be drafted`.
- **With preparing Proposals off**, nothing is drafted or skipped, and the Missed Workouts wait until it is on again.
  A waiting Proposal that no longer fits is still withdrawn, so a stale one is never accepted.

## Forecasts

Each Goal Event's Forecast, how it will likely go today and on its day, is kept current, so the phone shows it with no signal and the Coach explains it from the same numbers.
The [engine](../../engine/README.md#forecasting-a-goal-event) works it out.

- **Never on an Update or a Command.** The jobs Worker works it out, after an `update forecasts` message.
- **What asks for one.** Matching, after every run, so a new Activity and an approved Version both move it; measuring, when it finds something new; a Goal Event added or changed; and a Sync that finds the Thresholds changed.
- **Time passing asks too**, since a Forecast moves with the days to go: at 04:00 where the Athlete is, and in the nightly run, which also covers those whose time zone is unknown.
  Both ask for matching first when there is an approved plan, and matching asks for the Forecasts.
- **One is kept for each week**, the last worked out in it, with its engine version and input, so it can be replayed.
- **A race never counts for its own Forecast**, so its recap compares the result with what was forecast before it.
  Test: `works one out for each Goal Event ahead, keeps the last of one raced this week, and never counts its own day`.
- **Deleting a Goal Event deletes its Forecasts**, and one being worked out meanwhile leaves none behind.
- **The course shapes only the Forecast**, never the plan, so changing it drafts nothing.
- **A small move is no move.** Over a Phase and in the Weekly Review, a Forecast improved or slipped only when each likely time falls outside the other's range, since anything smaller is inside its own uncertainty.
  Test: `says a move inside either range held, never a gain it cannot show`.
- **What to work on.** Each carries the Goal Event's [Strong Point and Limiter](../../engine/README.md#strong-point-and-limiter), judged from the same input.

No job acts for a Synthetic Athlete, so [seeding](../../simulation/README.md#in-the-local-environment) works out their Forecasts and closes their Weeks on each start.
A Goal Event added to one from the phone gets its Forecast at the next seeding.

## Recovery after a race

The day after a goal race is when an Athlete is most likely to stop, so TrainWise has something to say then: a recap, which [coaching](../coaching/README.md#insights) raises as an Insight, and recovery sized to how long the race took, as a Proposal.
The [engine](../../engine/README.md#recovering-from-a-race) works the recovery out.

- **A and B Goal Events only**, raced as the plan held them; a C one is trained through.
- **The same day the watch syncs the race**, since matching leads to it.
- **A later Goal Event keeps its Taper**, so two close ones keep the Priorities the plan gave them.
- **Offered once.** One an approval left stale is offered again, and one the Athlete answered never is.
  Test: `offers it once, again only when it went stale unanswered, and never once declined`.
- **With preparing Proposals off**, none is drafted.

## Kept Weeks

TrainWise measures whether the Athlete keeps training to the plan, not whether they open the app, so each Week is judged once it ends: a [Kept Week](../../../../GLOSSARY.md) or not.
The [Weekly Review](#weekly-review), the offer of [more Availability](#more-availability), each Goal Event's Limiter and the retention numbers read it.

- **Only the floor counts.** A Week that skips its long run and still reaches enough of its Training Load is kept, since the Missed Workout's own Proposal answers the skip; one far over plan is kept too.
  Test: `is kept at 85% of its planned load, inside an Interruption and far over plan, and not at 70%`.
- **Against the plan as accepted**, so changes the Athlete accepted count, and only on the days a plan covered.
- **Time off is never held against them.** A day inside an Interruption counts as kept, whatever was done on it.
- **A race counts only in what was done**, since a Goal Event's Workout has no planned load.
- **Judged once, for good.** An Activity that arrives after the Week closed never changes it.
  Test: `stays as it was judged when an Activity of it arrives after it closed`.
- **The numbers stay here.** [PostHog](../../../README.md#posthog) learns only whether the Week was kept, and never of the history a first judgement reads.

## Weekly Review

Early on Monday, once a Week is judged, the Athlete gets one look back on it and one look ahead, so the habit that brings them back is weekly and needs no nagging.

- **None before the Week is judged**, rather than a provisional one that Sunday's Activities could still change.
  Test: `waits until the Week before this one is judged`.
- **It asks for nothing.** It names the waiting Proposals that change a day ahead, and never drafts one of its own.
- **Made once.** It compares the Forecasts as they stood when each Week was judged, so one worked out later never changes the review, and the phone notifies of it once, unless the Athlete turned that off in [Coach Settings](../athletes/README.md#coach-settings).
- **Looking back**, it says whether the Week was kept, how many of its Phase's Weeks were, how each Forecast moved, and the smaller Wins that notified no one.
  **Looking ahead**, it names the Week's Workouts and its hardest day.
- **It has no table of its own**: it is worked out from what is already kept.

## More Availability

A Week done far over plan can mean two things, and neither is the Athlete's fault: they had more time than TrainWise knew, or they overdid it.
The [Fatigue Insight](../../engine/README.md#noticing-what-the-athlete-should-know) watches the second.
This answers the first: after two such Weeks in a row, TrainWise asks whether they have more time, with a Proposal that raises their hours to fit what they did.

- **Never while Fatigue rises faster than planned**, since then the answer is rest.
- **Accepting it raises their hours**, changes the next Weeks, and drafts the rest of the season for the new hours.
  It is the one Proposal that changes a setting of theirs besides a day of time off.
- **Once for the same Weeks**, whatever the answer.
  Test: `leaves the plan and hours as they are once declined, and is not offered again for the same Weeks`.
- **With preparing Proposals off**, none is offered.

## Limits

The numbers an athlete notices, each changed only together with its constant.
They are defaults, with no record that the owner decided them, except two: the 80% of a kept Week is under [Owner choices](#owner-choices), and the three days that show a moved Threshold are under [the engine's](../../engine/README.md#owner-choices).

| What                                                        | Limit                                              | Held by                                       |
| ----------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------- |
| Goal Events at once                                         | 100                                                | `MOST_GOAL_EVENTS`                            |
| How far ahead a Goal Event may be                           | Two years                                          | `FURTHEST_YEARS`                              |
| How long a change made offline keeps its date               | 90 days                                            | `LONGEST_OFFLINE_DAYS`                        |
| Drafts the Athlete may ask for                              | 3 a minute                                         | `DRAFTS_LIMIT` in `workers/api/wrangler.json` |
| How far ahead a Workout can be changed by hand              | To the end of next week                            | `endOfNextWeek`                               |
| Changes one Proposal may hold                               | 100                                                | `MOST_CHANGES`                                |
| A Week is kept                                              | From 80% of its planned Training Load              | `KEPT_SHARE`                                  |
| When a Week closes                                          | 04:00 on the Monday after it, where the Athlete is | `CLOSES_AFTER_MS`                             |
| More Availability is offered                                | After two Weeks in a row above 120% of plan        | `OVER_PLAN_WEEKS` and `OVER_PLAN_SHARE`       |
| How far back Missed Workouts are answered after an approval | 14 days                                            | `OPEN_DAYS`                                   |
| A pain Proposal is offered again after the plan changes     | When reported in the last 7 days                   | `AGAIN_DAYS`                                  |
| A Threshold is proposed again after an answer               | Once 3 later days show the move                    | `AGREEING_DAYS`                               |
| A Threshold Test of a Sport is offered                      | At most once in 42 days                            | `TEST_EVERY_DAYS`                             |
| A raced Goal Event's Forecast stays                         | 7 days after it                                    | `RECAP_DAYS`                                  |

## Owner choices

- A change the Athlete makes by hand takes effect at once, with Undo, and is no Proposal to accept, since they chose it and the engine checked it (`applyWorkoutOption`). #529
- Changing a strength Workout's exercises by hand is no Proposal either, and needs Hevy; no reason is recorded for needing it, so ask before changing it (`changeWorkoutExercises`). #506
- A Week counts as kept from 80% of its planned Training Load; no reason is recorded, so ask before changing it (`KEPT_SHARE`).
- The Coach's word alone never keeps a Pain Report: the Athlete confirms it with a tap, since health data is theirs to share (`reportPain`). #286
- Pain never takes a Goal Event out of the plan: the training around it eases and the race is marked to confirm (`keeps its Restriction in every later plan, and keeps a Goal Event inside it for the Athlete to confirm`). #140
- A pain Proposal may ease or take out today's Workout until an Activity is matched to it, even when accepting a Draft kept today (`offers to take an unstarted run off today for pain, still once a Draft keeping today is approved`). #235
- Any change to the plan brings an unanswered pain Proposal back, and one the Athlete declined never comes back (`easePainAgain`).
- Time off from today changes today while nothing is done, although a session not yet synced can then be taken off, the trade-off Proposals already make (`takes an unstarted run off today for time off from today, as soon as its Draft is approved`). #566
- A day of time off opens only on the Athlete's own word to the Coach, since time off is their word that they cannot train (`outOfInterruption`); the record is the comment on `TIME_OFF` in the Coach's instructions, from #469.
- An easier day may swap the session with a later easy one, as the last resort after easing and shortening (`easierDay`). #214
- A new Threshold value is a kind of Proposal, so it never changes without the Athlete (`approveThresholdProposal`). #142
- A change is drafted by comparing inputs, not times, so none is missed around an approval (`inputsMoved`). #235
- The Weekly Review never drafts a Proposal of its own, so an unchanged Week asks for no tap (`previews the Week begun with its hardest day and only the Proposals changing it`). #407
- The Weekly Review compares Forecasts as they stood when the Week was judged, so a Sunday Activity synced before 04:00 on Monday counts and nothing later changes it (`compares the Forecast as it stood when the Week was judged, not as it moves after`). #407
- A Scenario too large for a Proposal is to become a Draft of the whole plan; until that is built, `tooLarge` refuses it. #289
