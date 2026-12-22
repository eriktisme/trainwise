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
