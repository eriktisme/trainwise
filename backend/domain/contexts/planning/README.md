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
- **A kept day makes a Version of its own.** When the Draft planned a kept day differently, the Version approved is the Draft with those days put back, and `kept_until` says up to which day they are the Athlete's.
- **Pain can still ease a kept today.** Accepting a Draft leaves a waiting pain Proposal stale, so it is offered again against the new Version, as [Pain](#pain) describes.
- **The phone keeps the same days by the same rule** when the Athlete accepts offline, as [the app's README](../../../../mobile/README.md#the-season-plan) describes, so a change to the rule changes both.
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
- **A Proposal changes the plan, never the Athlete's settings.** So a what-if past their Availability cannot become one.
- **One over a whole season is often too large for a Proposal.** Until it can become a Draft, which is not built yet ([#289](https://github.com/eriktisme/trainwise/issues/289)), the Athlete changes the setting itself, which drafts the whole plan.

## Race Week

In the week before an A or B Goal Event the Athlete gets their Race Week: how to pace it, what is left of the Taper and a Fuelling Checklist, which the [Training Engine](../../engine/README.md#race-week) works out.
It is not stored: each Update works it out again, so a changed Target, Threshold or Pain Report shows at once.

## Pain

When the Athlete says something hurts, TrainWise stops pushing: it offers a Proposal that takes what is hard or painful out of the coming days, says to see a professional when it may matter, and never names a diagnosis, as section 7 of the [product brief](../../../../PRODUCT.md) asks.

- **One way in.** Everything that hears pain hands it to `reportPain` in `index.ts`: the `reportPain` Command, "it hurt" to an [Activity Question](../training/README.md#activity-questions), soreness that hurts in a Check-in, and what the [Coach](../coaching/README.md) heard.
  The Coach only drafts a Pain Report; nothing is kept until the Athlete confirms it in the app.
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
- **It can ease today**, while no Activity stands in for one of today's Workouts: eased in place or taken out, never made harder.
  A Goal Event today stays, marked for the Athlete to confirm.
  Test: `keeps a race on today, only marked for the Athlete to confirm, and never lets it leave`.
- **Offered again after a Draft is accepted**, since that leaves it stale, and never once the Athlete answered it.
  Test: `offers a report again after a Draft is approved, never once a Proposal for it was declined`.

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
- **Made once.** It compares the Forecasts as they stood when each Week was judged, so one worked out later never changes the review, and the phone notifies of it once.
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
