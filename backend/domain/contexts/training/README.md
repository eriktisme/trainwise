# Training

What each athlete actually did: it keeps their Activities, the sessions a device recorded, so the screens, the Training Engine and the Coach all read the same history.

An Activity belongs to one Athlete, by the Athlete's ID, and holds what a device measures: its Sport, when it started, its moving time, its distance, average heart rate and power where the device recorded them, and its Training Load.
A measure a device did not record, such as the distance of a strength session, is absent rather than zero, so an average never counts it as nothing.
It also keeps how far it climbed, the device that recorded it and which Provider sent it, so the Activity screen can say where it came from.
A run or ride keeps its time in each of the Athlete's Zones, each counted easy, steady or hard, as [Time in zones](#time-in-zones) describes.

- **Recording.** `recordActivities` adds the Activities the Athlete does not have yet, by their ID, and answers how many were new, so the same Activities arriving twice change nothing.
  The [simulation](../../simulation/README.md) records them this way.
- **Recording from a Provider.** `recordActivitiesFrom` stores Activities a Provider sent, with which Provider and the Provider's own ID for each, and gives each its UUIDv7 here.
  A unique index on the Athlete, the Provider and that ID keeps one copy of each, so the [Import](../providers/README.md#importing-history) fetching the same page twice, or running again after a reconnect, changes nothing, and an Activity already stored keeps the ID the phone has.
  An Activity the Provider changed, such as renamed, given another type or a recalculated load, replaces the stored one in place; one that arrives unchanged is left alone, so fetching it again sends the phone nothing.
- **Removing.** `removeActivitiesFrom` deletes the Activities a Provider deleted, by the Provider's ID for each, and keeps each one's IDs in `training.removed_activities`, so the next Update can tell the phone it went.
  Given the place in the Update a fetch began at, `recordActivitiesFrom` stores nothing removed after it, so a slow fetch never brings back what a newer webhook removed.
  Each one keeps which account at the Provider sent it, and `removeActivitiesOfOtherAccounts` removes those any other account sent, which [connecting an account](../providers/README.md#connecting) does in the same transaction as the new Connection, since another account's training is not the Athlete's any more, even one disconnected long before.
  One stored before Activities kept their account has none, and stays until `claimActivitiesOfUnknownAccount` marks it as the account being disconnected or replaced.
  A removal is one small row, kept for good, since a phone that has not asked for months must still hear of it.
- **Reading.** `activitiesOf` answers every Activity of the Athlete a transaction is for, oldest first.
  `activitiesWithMatchesBetween` answers those started between two times, each with its effort, Match and the day the Provider said it started on, for the [Coach](../coaching/README.md)'s `activities` tool.
- **Fitness, Fatigue and Form.** They come from Training Load alone, so the app works them out from the Activities on the phone, where they open offline and move as soon as an Activity arrives.
  The model is the one Intervals.icu uses: each day, Fitness moves towards that day's total Training Load by 1 - e^(-1/42) of the gap, an exponentially weighted average over about 42 days, and Fatigue by 1 - e^(-1/7), over about 7 days.
  Both start from nothing before the Athlete's first Activity, and Form is Fitness minus Fatigue.
  While any Activity's Training Load is unknown, as after an older API, the app shows neither, since a guess would show the wrong numbers.
  Form is read by its share of Fitness, in Intervals.icu's zones: above +20% transition, +5% to +20% fresh, -10% to +5% grey zone, -30% to -10% optimal, and below -30% high risk.
  Intervals.icu publishes no page of these bounds; the fresh and optimal bands and the -30% edge are as its users and its developer give them on the [Intervals.icu forum](https://forum.intervals.icu/t/zones-of-form-in-fitness-chart/3623), with transition and grey zone the bands either side.
  The [mobile README](../../../../mobile/README.md#fitness-and-fatigue) has where the code is.
- **Updates.** `activityChangesAfter` answers a page of what changed for the Athlete after a place in their Update: Activities added or changed, and the IDs of Activities removed, in one order.
  Every write numbers what it changed from a counter per Athlete, `training.update_counters`, in the same transaction, and the phone's cursor is the last number it was given.
  The writer takes the counter's row lock before numbering and holds it until it commits, so a second writer for the same Athlete numbers only after the first has committed, and numbers follow the order writes commit in.
  An Update that has handed out a number has therefore seen every write numbered before it, and anything that commits later gets a higher number, however long its transaction stayed open, as the Import's does across a request to Intervals.icu.
  An order by when a transaction began, which the Update used before, would skip a row whose transaction began first but committed after a later one was handed out.
  The lock is taken only once the write is ready, after any request to a Provider, and only for one Athlete, so writers for different Athletes never wait on each other.
  A row written without a number, such as by a Worker still running older code during a deploy, is numbered by the next write for that Athlete.
  Changes and removals come from one statement, so both are read from the same snapshot.
- **Measures.** What a list of Activities never carries is worked out after an Activity is stored, by [`providers`](../providers/README.md#measuring-activities): a ride's power curve and best 20-minute power, a run's Best Efforts, a run's pace at each heart rate, in bands 5 beats per minute wide, and a run's or long ride's heart-rate drift over its second half.
  The power curve is the most power held for 5 seconds, 1, 5 and 20 minutes and an hour, and the Best Efforts the fastest 400 m, 1 km, 5 km, 10 km, half and marathon, each only for what the Activity lasted or covered, in `power_curve` and `best_efforts`, an empty list for a run or ride measured with none and null until measured; the bests in Progress are the best of these over 12 months, worked out on the phone, and `activityBestsBetween` answers them for the Win a new best raises.
  `activitiesToMeasure` answers the newest of a Provider's Activities not yet measured, and `recordActivityMeasures` stores what was found, with the climb and device, and marks each measured in `measured_at`.
  It also answers one measured before time in zones were kept, marked `onlyZones`, so only those are asked for.
  An Activity the Provider changed waits to be measured again, and the phone is sent one again only when what it shows changed.
  A Synthetic Athlete's come measured already, from the simulation.
- **Hidden bests.** The Athlete may hide an Activity's Best Efforts from their bests, such as for a GPS glitch, through the `hideBests` Command, as [Hidden bests](#hidden-bests) describes.
- **Perceived effort.** How hard the Athlete says an Activity felt, from 1, very easy, to 10, the hardest they could, through the `rateEffort` Command, or null to take it back, as [Perceived effort](#perceived-effort) describes.
- **Matching.** Each Activity on a day an approved Season Plan covers is matched to the Workout it carried out, and compared with it, as [Matching Activities to Workouts](#matching-activities-to-workouts) describes.
- **Asking.** An Activity that departed from its Workout in a way only the Athlete can explain gets one question, as [Activity Questions](#activity-questions) describes.
- **Tables.** `training.activities`, in the context's own `training` schema.
  Its `athlete_id` is a plain ID, without a foreign key to `athletes`, as [Schemas](../../../README.md#schemas) explains.
  The API holds `SELECT`, `INSERT`, `UPDATE` and `DELETE` on it, and `SELECT`, `INSERT` and `UPDATE` on `training.removed_activities` and `training.update_counters`, each with its own policy on `athletes.current_athlete_id()`.
- **Across athletes.** A query across athletes sees every real Athlete's Activities and no Synthetic Athlete's, as [Looking across athletes](../../../README.md#looking-across-athletes) explains.
- **Erasing.** `trainingEraser` deletes every Activity of an Athlete whose account is erased, the IDs of those removed and their place in the Update, as [erasing an account](../../erasure/README.md) describes.
- **Erasing matches.** `trainingEraser` also deletes what each Activity matched, how hard each felt, the questions asked about them with their answers, and the Athlete's Missed Workouts; a Workout Review is the [Coach](../coaching/README.md#workout-reviews)'s, erased with its turns.
- **Entry points.** `index.ts` exports `recordActivities`, `recordActivitiesFrom`, `removeActivitiesFrom`, `activitiesOf`, `activitiesOfRange`, the Activities of a range of the Athlete's days with what matching made of each, which the [Export](../../../README.md#export-tokens) shows, `measuredActivitiesBetween`, the runs and rides of a stretch of days with their measures, which [Threshold Proposals](../planning/README.md#threshold-proposals) read, `activityChangesAfter`, `activitiesToMeasure`, `recordActivityMeasures`, `rateEffort`, `hideBests`, `matchActivities`, `explainActivity`, `answerActivityQuestion`, `whyActivityStandsOut`, which [Workout Reviews](#workout-reviews) read, `missedWorkoutsOf`, `workoutDoneOn`, which [sending to the watch](../providers/README.md#sending-workouts-to-the-watch) reads before it changes today, `workoutsDoneBetween`, the Workouts an Activity carried out or stood in for, which a [Forecast](../planning/README.md#forecasts) counts to say how closely the plan was followed, `workoutsCompletedBetween`, those carried out in full rather than cut short, which mark a Milestone reached, `trainingLoadDoneBetween`, the Training Load done each day but for an Activity the Athlete said was not training, which judges a [Kept Week](../planning/README.md#kept-weeks), the `Activity`, `Match`, `Comparison` and `PlannedWorkout` types and `trainingEraser`.
  For the [support console](../../console/README.md#the-activities-and-delivery-tab) it exports `recentActivitiesOf` and `newestActivityStoredOf`, which read no name, heart rate or comparison.

## Time in zones

The Easy and hard screen in Progress, still behind a flag, shows how each week's time split between easy, steady and hard against the plan's intended split, so the Athlete sees whether their easy training was really easy.
This context keeps what that needs on each Activity.

- **Where it comes from.** Intervals.icu works out the seconds an Activity spent in each of the Athlete's Zones, and sends them on the list of Activities at no extra request, as [the Import](../providers/README.md#importing-history) asks for them.
  Heart rate comes first, since the Zones the plan sets are felt that way too; a run without it goes by pace, and a ride by power.
  Heart-rate Zones arrive as beats per minute, so one without the threshold heart rate Intervals.icu set them from, `lthr`, goes by pace or power too.
  Power's `SS`, its sweet spot, overlaps two Zones and is left out; the OpenAPI document names no other entry, so the rest count as Zones in order, and a list that does not match the ceilings counts as none.
  Only runs and rides keep them, since the plan's split covers only those.
- **Easy, steady and hard.** Each Zone counts by where its middle sits against the Threshold it was set from, among the [Training Engine](../../engine/README.md)'s own bands: below where tempo starts is easy, from there to where threshold starts is steady, and above is hard.
  That is the same split the phone gives a Workout's steps: recovery and endurance easy, tempo and sweet spot steady, threshold and VO2max hard, as `ZONE_KIND_OF_INTENSITY` in [`@repo/contracts`](../../../../packages/contracts/README.md) names them.
  On Intervals.icu's default seven Zones that makes Zones 1 and 2 easy, Zone 3 steady and Zones 4 to 7 hard, for heart rate, pace and power alike, which `time-in-zones.spec.ts` in providers holds; Zones the Athlete set themselves count the same way.
  The middle is how the engine names the Zone a band sits in, so a Zone counts as the steps planned in it do; a sweet-spot ride held inside power Zone 4 still counts hard.
- **None and not yet.** A run or ride with none of its Zones recorded, and every other Activity, keeps an empty list; one stored before they were kept has none at all until [measuring](../providers/README.md#measuring-activities) asks, and the phone is sent it again once it has them.
- **The weekly split.** The phone works it out, as it does Fitness and Fatigue: it holds every Activity and the Season Plan's Workouts with each step's minutes and intensity, knows the Athlete's own weeks, and shows it offline as soon as an Activity arrives.
  The plan's intended split is the minutes of the approved Season Plan's steps per kind, warm-ups and cool-downs counting easy, as the watch records them.

## Matching Activities to Workouts

After a run, the Athlete sees it next to what was planned: whether it carried out a Workout, step by step on target or not, and which Workouts went missed.
Planned versus done is how TrainWise knows what really happened, which every later adaptation of the plan depends on.

The Workouts live in the [planning](../planning/README.md) context's Season Plan, and planning already reads this context's Activities, so this context never reads planning.
Its use cases take the Workouts as `PlannedWorkout`s through a function, `WorkoutsPlanned`, which the jobs Worker and the API's Command registry give them from planning's `workoutsPlannedBetween`.

- **When.** Storing or removing Activities from a Provider records a `match activities` message in the same transaction, naming the first and last day it touched, with an ID made from the Athlete and the place in the Update the write took.
  It is marked `stored`, so matching can ask planning whether a late Activity [reaches the Season Plan](../planning/README.md#a-late-activity).
  So an Activity fetched again unchanged asks for nothing, and the Import asks once per page and relays them as its last step.
  The jobs Worker matches as the Athlete, through `asRealAthlete`, and records the message handled in the same transaction, so a message delivered twice matches once.
  A run and an Athlete's answer each take the Athlete's matching lock first, a transaction-scoped advisory lock, so neither reads before the other has committed, and a run's save never replaces an answer.
  Approving a Season Plan asks for it too, so Activities are matched to the new plan's Workouts.
  The nightly run also asks for matching once for every real Athlete with an approved Season Plan, connected or not, so a Workout is marked missed even when nothing arrived, and the hourly run asks for each one whose day reached 04:00 where they are, as Missed below describes.
  The jobs Worker never acts for a Synthetic Athlete, so one is matched only by calling `matchActivities` directly, as `matching.integration.spec.ts` does.
- **Which days.** Every run matches the last 14 days, as far back as the nightly catch-up of Activities looks, and any days the message names.
  Each of those days is matched again from scratch, so running it twice changes nothing, and an Activity arriving late takes its Workout back.
  A day no approved Season Plan covers is left alone, so years of imported history never wait for an answer.
- **The day of an Activity.** A Workout's date is the Athlete's own day, so an Activity is matched by the day it started on where they were, which Intervals.icu gives as its local start time.
  An Activity without one, such as a Synthetic Athlete's, counts on its day in UTC.
- **Matching.** An Activity matches a Workout of the same Sport on the same day, lasting from half to twice its planned time; a Goal Event has no planned time, so racing it on its day is it.
  When several could pair, the closest pairs go first: nearest in time, and for intervals nearest in the number of repeats done, a repeat more or fewer weighing as much as a tenth of the time.
  Laps all of one kind count as no repeats told apart, so they never make a Workout look partly done.
  Each Activity matches at most one Workout and each Workout at most one Activity, and ties go by ID, so the same day always pairs the same way.
  A mobility Activity matches a mobility Workout as any other does; one that matches none is filed as extra without asking, since mobility is planned only for an Athlete who chose it.
- **Moved Workouts.** A Workout the Athlete moved off today to a later day, through a [Workout Option](../planning/README.md#workout-options), carries the day it came from as `movedFrom`, and an Activity of its Sport on that day matches it as if it were still there, after any Workout still planned on that day.
- **Swapped for Readiness.** A session swapped off today for an [easier day](../planning/README.md#easier-days) carries `movedFrom` and, as `swappedWith`, the Workout brought onto today in its place: an Activity today is whichever of the two it is closer to, with no preference for the one still planned there, and once the swapped one is done there, the one brought in is not missed.
  The one brought in carries neither, so it never takes an Activity on the day it came from.
  The session may have been done before the move reached TrainWise, as when the watch had not synced, and the later day would otherwise plan it a second time.
  A move stays within its Week, so a run reads six more days either side for one, and a Workout matched on the day it came from is never also counted missed on its new day.
- **Unmatched.** An Activity that matches nothing waits for the Athlete to say what it was, through the `explainActivity` Command: done in place of a Workout planned within a week of it, extra training, or not training at all.
  Matching never overwrites an answer, and the Athlete may change it; a change that frees the Workout it stood in for asks for that day to be matched again, so the Workout can match another Activity or be missed.
  An Activity matched without asking, or on a day no plan covers, is refused as `activity not waiting`.
  A Workout another Activity already counts as is refused as `workout already done`, one not in the plan within a week as `workout not found`, and an Activity the Athlete does not have as `activity not found`.
- **Comparing.** A matched or replacing Activity is compared with its Workout as a whole, its time and Training Load, and step by step: time, pace, power, heart rate and Training Load for each.
  A Workout of one step is compared with the whole Activity.
  For more steps, the Activity's intervals are used, which Intervals.icu sends when one Activity is fetched with `?intervals=true`, in the request a webhook makes anyway: one for one when it told apart as many parts as were planned, and otherwise each planned repeat with the next part done as work.
  Parts all of one kind are the watch's laps, such as one per kilometre, which end where they fall rather than where a step does, and Intervals.icu labels every one of them work.
  Then the planned steps are laid along the Activity, stretched to the time it took, and each step gets what was done in its stretch: heart rate and power averaged over its seconds, distance and Training Load by each lap's share.
  An Activity that came only from a list, as the Import and the nightly catch-up fetch them, has no intervals, so only the whole is compared until a webhook brings them.
  Time and Training Load within a tenth either way are on target; pace, power and heart rate are on target inside the planned band.
  A Workout is partly completed when the Activity lasted under four fifths of its time or did fewer repeats than planned, and completed otherwise.
- **Missed.** A Workout whose day has ended where the Athlete is, with no Activity matched to it or answered as it, is a Missed Workout, kept in `training.missed_workouts`.
  Where they are is the [time zone](../athletes/README.md#time-zone) their phone last sent; the jobs Worker reads it and hands it to `matchActivities`.
  It is marked by the first matching after their midnight: the next Activity to arrive, or else the hourly run, which asks for matching for every real Athlete with an approved Season Plan whose day reached 04:00 since the run before, so an Athlete in `Europe/Amsterdam` has Monday's Workout marked missed by about 04:00 on their Tuesday.
  It waits until 04:00 rather than midnight so a Workout done late in the evening, whose watch syncs only after midnight, has usually arrived first; one that arrives later still takes its Workout back.
  Until their phone has sent a zone, a day ends only once it has ended everywhere on Earth, at noon UTC the day after, and the nightly run at 03:30 UTC marks it, so Monday's Workout is missed by Wednesday at 03:30 UTC at the latest.
  The nightly run still asks for every Athlete, zone or not, so a missed hourly run costs a day at most.
  Marking a Workout missed records a `workout missed` message, and one no longer missed, because an Activity arrived late or the Athlete answered one as it, records `workout no longer missed`, each with the Workout's ID and day, in the transaction that marks it.
  The jobs Worker hands both to [`planning`](../planning/README.md#missed-workouts), which answers the Missed Workouts of that Week with a Proposal.
  One it skips without a Proposal gets its `reasons`, such as `skipped`, through `noteMissedWorkout`, the only change the API may make to a Missed Workout, and an Update carries them with it.
- **On the phone.** An Update sends each Activity with its `match`, and an Activity whose Match changed is numbered again, so the phone hears of it in order.
  `missedWorkoutsOf`, given the current Season Plan's first day, answers the Missed Workouts an Update carries whole on every page, the days the phone shows.
- **Tables.** `training.activity_matches`, one row per Activity on a covered day, and `training.missed_workouts`, one row per Missed Workout, each with its own policies on `athletes.current_athlete_id()` for the API, which may read, add and delete both, change a match and give a Missed Workout its `reasons`.
  A Workout is a plain ID from planning, with its date, and no foreign key.

## Perceived effort

The watch measures what the body did; only the Athlete knows how hard it felt.
So any Activity of theirs, matched or not, takes one optional answer to "How hard did it feel?", from 1 to 10, which the Coach and later decisions can weigh beside what was measured.

- **Their own view.** It is kept in `training.perceived_efforts`, apart from the Activity, so it never changes what the device recorded, and an Update carries it beside the Activity as `effort`.
- **Changing it.** `rateEffort` sets it, replaces it, or with null takes it back; the same answer twice changes nothing, and only a change sends the Activity to the phone again.
  An Activity the Athlete does not have is refused as `activity not found`, whoever else holds it.
- **Reused.** An [Activity Question](#activity-questions), which asks only when the answer would change something, takes its optional effort through the same Command and table, so there is one effort per Activity however it was asked.
- **Tables.** One row per Activity rated, keyed by the Athlete and the Activity, with its own policies on `athletes.current_athlete_id()` for the API, which may read, add, change and delete it, and erased with the account.

## Hidden bests

A GPS jump can give a run a 5 km in an impossible time, and a power meter a spike, and a false best then hides every real one for a year.
Efforts past what any person has done never count, by fixed limits the [Training Engine](../../engine/README.md#noticing-what-the-athlete-should-know) and the app hold; one that gets through anyway, the Athlete hides.

- **One effort or all.** `hideBests` with `hidden` true leaves an Activity's Best Efforts out of the bests, the Bests screen, its New best card and the new-best Win, and the next best effort takes over; false brings them back.
  With `measure`, a distance in metres or a duration in seconds, it hides or shows only that effort, such as a 5 km a GPS jump spoiled while the 10 km around it is real; without, all of them, for a glitch that spoiled the whole Activity.
- **Only how bests are shown.** It is `bests_hidden` and `hidden_efforts`, the list of measures hidden one by one, on `training.activities`, which a Provider never writes, so storing the Activity again keeps them; the Activity, its Training Load, its Match and what the Coach reads stay as they were.
  An effort counts when neither hides it, so showing the whole Activity again leaves an effort hidden on its own still hidden.
- **Changing it.** Each Command hides or shows one effort, or the whole Activity, rather than sending the whole list, so two made on two phones, or offline, both hold, whatever order they arrive in.
  The same answer twice changes nothing, and only a change sends the Activity to the phone again, as `bestsHidden` and `hiddenEfforts`.
  An Activity the Athlete does not have is refused as `activity not found`, whoever else holds it.

## Activity Questions

Most Activities say all there is to say, so TrainWise asks nothing about them.
When one departs from its Workout in a way only the Athlete can explain, it asks one short question, answered with a tap, so a session cut short because it hurt is not read like one cut short on purpose, as section 4.5 of the [product brief](../../../../PRODUCT.md) asks.

- **When.** Matching asks, in the same transaction, about an Activity matched to a Workout without asking, from how the two compare, by `reasonsToAsk` in `domain/question.ts`, a rule with no I/O.
  It asks when the Activity was cut short, under four fifths of the planned time, or stopped before every planned repeat was done, or when at least half the main steps were well under their pace or power, more than 5% past the slower edge of the band, or had a heart rate more than 3% above its band while the pace or power was not above its own.
  Only the main steps count, never the warm-up or cool-down.
  Going faster or stronger than planned asks nothing, since the answer would change no decision, and neither does a race, which has no planned time, an Unmatched Activity, which waits for its own answer, or one on a day no plan covers.
- **Once.** An Activity is asked about at most once, kept by a primary key on the Athlete and the Activity, however often matching runs.
  An unanswered question about an Activity that no longer departs, as once its intervals arrive on target or it no longer matches a Workout, is withdrawn, and kept, so it is not asked again.
- **Only while the Coach may look.** With looking at Activities turned off in the Athlete's [Coach Settings](../athletes/README.md#coach-settings), matching asks no new question, and still withdraws one about an Activity that no longer departs.
- **Expiring.** A question waits until the third day after the Activity's own day, and is asked only while it could still wait, so an Import of old training asks nothing.
  After that day an unanswered one is no longer shown, rather than piling up.
- **Answers.** The `answerActivityQuestion` Command answers from a closed list: on purpose, too tired, felt harder than it should, or it hurt, and the Athlete may change it while the question waits.
  An answer made before the question expired, on the Athlete's own calendar in their time zone, counts when it arrives later, as from a phone offline, since a Command carries when it was made.
  With no time zone from their phone, it counts until the day has ended everywhere, so a question never closes early.
  Effort is given apart, through `rateEffort`, so an Activity has one effort however it was asked.
  A question withdrawn, expired or never asked is refused as `question not waiting`, and an Activity the Athlete does not have as `activity not found`.
  An answer is stored only while its question is not withdrawn, in the same statement, so matching withdrawing it meanwhile never leaves one both withdrawn and answered.
- **It hurt.** "It hurt" carries a Pain Report, as `reportPain` takes one, and the API's Command registry hands it to [planning's pain rule](../planning/README.md#pain) in the same transaction, so it leads to the same Proposal as reporting pain, and drafts the Season Plan again in the same way.
  Training never reads planning: `answerActivityQuestion` is given the pain rule as a function, as matching is given the Workouts.
  The pain reaches the pain rule even when the question no longer waits, since everything that hears pain passes it on, so "it hurt" is accepted then, and only the answer is not kept.
  The question keeps the ID of the Pain Report its answer made.
  Changing the answer afterwards leaves that Pain Report and its Proposal as they are, and answering "it hurt" again sends the new Pain Report as Something hurts would, since the pain rule already reads more than one.
- **Their own account.** The answer is kept in `training.activity_questions`, apart from the Activity, so it never changes what was measured.
  An Update carries it on the Activity as `question`, with its reasons, the day it expires and the answer, and a withdrawn one as none; the [Coach](../coaching/README.md)'s `activities` tool reads it there too.
- **Tables.** `training.activity_questions`, one row per Activity asked about, with its own policies on `athletes.current_athlete_id()` for the API, which may read and add one, and change only when it was withdrawn and its answer; none is ever deleted but by erasing the account.

## Workout Reviews

Most finished Workouts need no comment, so the Coach writes a [Workout Review](../../../../GLOSSARY.md) only of one that stands out, so the Athlete hears about the sessions that matter without reading about every easy run.
Training decides when one is due; the [Coach writes it](../coaching/README.md#workout-reviews).

- **What stands out.** `reasonsToReview` in `domain/review.ts`, a rule with no I/O, gives every reason an [Activity Question](#activity-questions) would ask, and two more.
  Clearly ahead: every main step has a pace or power target, each is within a tenth of its band's width of the fast edge or past it, `AT_FAST_EDGE`, and the heart rate stayed on target, so it was fast without straining.
  Effort far from plan: the [effort](#perceived-effort) the Athlete rated is 3 points or more, `FAR_FROM_PLAN`, from what the Workout intends, either way.
  What a Workout intends comes from planning as session RPE by its main step's intensity, from 2 for recovery to 8 for VO2max, and none for strength or a Goal Event, so neither stands out by effort.
- **When.** Matching asks for one in the same transaction as it asks a question, by recording a `write workout review` message named after the Activity, so each Activity asks once however often matching runs.
  While a question about it waits, the review waits too, so the Coach knows why a run was cut short before it writes; answering the question, or the question expiring, lets the next match ask, and `answerActivityQuestion` asks in the same transaction as it keeps the answer.
  It is asked only until the fifth day after the Activity's own day, `REVIEW_DAYS`, so an Import of old training asks for none, and only while the Coach may look at Activities.
- **A rating that changes it.** `rateEffort` asks again when a rating makes the effort reason appear or go away: for an Activity that stood out already, it records a second message, `again`, named apart, so the review is added to at most once; for one that did not, the rating may make it stand out and ask for the first.
  Any other rating asks nothing.
