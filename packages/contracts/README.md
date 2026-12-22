# @repo/contracts

The shapes of what the TrainWise app and the API say to each other, written once so the two cannot disagree.

Each shape is a [Zod](https://zod.dev) schema.
The API parses what it answers with it, so a response that drifts from the contract fails on the server rather than on a phone.
The app parses what it receives with the same schema, and both get the TypeScript type from it, so a breaking change fails type-check on both sides.

It grows one shape at a time as endpoints and sync commands arrive.

## What you will find

- `src/flags.ts`: `FLAGS`, every feature flag the app reads, by its key in PostHog, with the plain name a deploy gives it there, and `Flag`, one of those keys.
  The app reads them, and the backend's deploy makes each one in PostHog, as [the backend's README](../../backend/README.md#the-apps-feature-flags) describes.
- `src/athletes.ts`: `Athlete`, the signed-in person's Athlete, which `GET /v1/me` answers, and whether it is a Synthetic Athlete, so the app can label one.
  `TrackingChoice` is the iPhone's tracking setting for TrainWise, and `SetTrackingChoice` the payload of `setTrackingChoice`, which only builds before consents send and the API keeps nothing from, as [the `athletes` context's README](../../backend/domain/contexts/athletes/README.md#tracking-choice) describes.
  `ErasedAccount` and `ErasureRefusal` are what `DELETE /v1/me` answers, as [erasing an account](../../backend/domain/erasure/README.md) describes.
- `src/consents.ts`: `Consent`, what the Athlete is asked to agree to, `health data`, `coach` and `app use`, and `CONSENT_WORDING`, the version of the words each is asked in, raised when a change of words needs asking again.
  `AnswerConsent` is the payload of `answerConsent`, which agrees or says no to one; `ConsentRefusal` names why one was refused; and `Consents`, each a `ConsentAnswer` or null, is what the Update carries as `consents`.
  The rules are in [the `athletes` context's README](../../backend/domain/contexts/athletes/README.md#consents).
- `src/console.ts`: `ConsoleBackend`, what the support console's Worker may ask the backend over its service binding, and `ConsoleAthlete`, an Athlete as the console shows them, as [the backend's README](../../backend/README.md#the-console-one-athlete-at-a-time) describes.
  `AuditWhy` is the reason every look at an Athlete carries, `AuditLine` one line of the audit log and `AuditFilter` which of them to list, as [the audit log](../../backend/domain/console/README.md) describes.
  Both sides ship in one deploy and no phone reads it, so it may change freely, and only what the browser sends is a schema.
- `src/activities.ts`: `Activity` and `Sport`, an Activity as the phone keeps it, with its Training Load, from which the app works out Fitness and Fatigue, and its `match`, null on a day no approved Season Plan covers and absent from an older API.
  It also carries what the Activity screen and the Progress tab show beyond the totals: its climb, the Provider and device it came from, its best 20-minute power and its `HeartRatePace`, the pace it held at each heart rate, each null when there is none and absent from an older API.
  Its `timeInZones` is a run's or ride's `ZoneTime` in each of the Athlete's Zones, lowest first, each with its `ZoneKind`, easy, steady or hard: empty when none was recorded, and null until the API has asked.
  `ZONE_KIND_OF_INTENSITY` names which of the Season Plan's step intensities count as each kind, which the API counts Zones by too, so the phone can set the plan's intended split beside what was done; the rules are in [the `training` context's README](../../backend/domain/contexts/training/README.md#time-in-zones).
  A run's `bestEfforts`, each a `BestEffort`, and a ride's `powerCurve`, each a `PowerCurvePoint`, are its Best Efforts, which the bests in Progress are found from.
  Each is an empty list for a run or ride measured with none, such as a ride without power, and null for one not measured yet, so the phone calls a best new only once the year before it is measured in full.
  Its `effort` is how hard the Athlete said it felt, from 1 to 10, kept as their own view apart from what was measured.
  `RateEffort` is the payload of `rateEffort`, which sets that effort or, with null, takes it back, and `EffortRefusal` names why one was refused; the rules are in [the `training` context's README](../../backend/domain/contexts/training/README.md#perceived-effort).
  Its `bestsHidden` says the Athlete hid all its Best Efforts from their bests, such as for a GPS glitch, and `hiddenEfforts` the distances or durations they hid one by one; `HideBests` is the payload of `hideBests`, which hides all of them, or with `measure` one, or brings them back, refused with the same `EffortRefusal`; the rules are in [the `training` context's README](../../backend/domain/contexts/training/README.md#hidden-bests).
  Its `question` is the one `ActivityQuestion` asked about how it departed from its Workout, with its `QuestionReason`s, the day it expires and the Athlete's `QuestionAnswer`, null when none was asked.
- `src/questions.ts`: `AnswerActivityQuestion`, the payload of `answerActivityQuestion`, which gives or changes that answer from a closed list; "it hurt" carries a `ReportPain`, so it leads to the same Proposal as reporting pain, and `QuestionRefusal` names why one was refused.
  The rules are in [the `training` context's README](../../backend/domain/contexts/training/README.md#activity-questions).
- `src/check-ins.ts`: `CheckIn`, today's Check-in as an Update brings it, with its questions, the parts of Readiness in doubt behind them and the Athlete's answers so far, and `RecordCheckIn`, the payload of `recordCheckIn`, which gives or changes answers to the Check-in of a day, each a `CheckInQuestion` with a `CheckInAnswer`: worse, as usual or better than the Athlete usually feels, or for soreness only, that it hurts, which carries a `ReportPain`, so it leads to the same Proposal as reporting pain.
  `CheckInRefusal` names why one was refused; the rules are in [the `wellness` context's README](../../backend/domain/contexts/wellness/README.md#check-ins).
- `src/readiness.ts`: `Readiness`, with each `ReadinessPart`, and `WellnessDay`, as [Updates](#updates) describes.
  `RecordWellness` is the payload of `recordWellness`, the daily summaries the phone worked out from a `PhoneProvider`, `apple health`, each a day, a `PhoneMeasure` and a value, at most `WELLNESS_BATCH_LIMIT` of them, and `WellnessRefusal` names why one was refused, a day that has not begun anywhere yet.
  A night's sleep is filed under the Athlete's local day they woke on, as Intervals.icu files it, so a night from Sunday into Monday is Monday's; a value no body produces is kept and marked, not refused.
  For #180: send a night only once it has ended, never a partial summary, and split a long history into batches of at most `WELLNESS_BATCH_LIMIT`.
  Each source keeps its own Usual Range, so the phone's night may come first and be read before Intervals.icu's arrives: it may settle that day's Check-in, and an easier day offered from it may be withdrawn once Intervals.icu's lands.
  The rules are in [the `wellness` context's README](../../backend/domain/contexts/wellness/README.md#wellness-from-the-phone).
- `src/goal-events.ts`: `GoalEvent`, a Goal Event as an Update brings it, and the payloads of the Commands that add, change and remove a Goal Event, with its `Priority` and `Target`, as [Goal Events](#goal-events) describes.
- `src/availability.ts`: `Availability`, when and how much the Athlete can usually train, `SetAvailability`, the payload of the command that replaces it, and `AvailabilityRefusal`, why the API refused one.
- `src/chosen-sports.ts`: `ChosenSports`, the Sports the Athlete chose to train, from running, cycling, strength and mobility, with their `StrengthFocus`, lower body or full body, `ChooseSports`, the payload of `chooseSports`, the command that replaces them, and `ChosenSportsRefusal`, why the API refused one; the rules are in the [`athletes` context's README](../../backend/domain/contexts/athletes/README.md#chosen-sports).
- `src/interruptions.ts`: `Interruption`, a dated period that limits training, which the app shows as time off, the payloads `AddInterruption`, `ChangeInterruption`, `EndInterruption` and `RemoveInterruption`, and `InterruptionRefusal`.
  `COMMAND_PAYLOADS` names these payloads `setAvailability`, `addInterruption`, `changeInterruption`, `endInterruption` and `removeInterruption`.
  An Interruption carries its type, dates, restriction, for a busy period whether training eases back in afterwards, and for time off that is not medical its Sports Still Possible, and nothing more, since an illness, injury or surgery is health data; the rules are in the [`athletes` context's README](../../backend/domain/contexts/athletes/README.md#availability-and-interruptions).
- `src/season-plans.ts`: the payloads `DraftSeasonPlan`, which asks the Training Engine for a Draft of the Season Plan with an ID made on the phone and the phone's today, `ApproveSeasonPlan`, which makes a Draft the current Season Plan, and `DeclineSeasonPlan`, which keeps the plan as it is and stops offering the Draft; `COMMAND_PAYLOADS` names them `draftSeasonPlan`, `approveSeasonPlan` and `declineSeasonPlan`.
  A Draft carries its `changes`, each an `InputChange`, what the Athlete changed since the plan it was drafted on, such as a Goal Event added with its name and day; `NotPlanned` is what the plan leaves out after a decline.
  `SeasonPlanVersion`, with its `PlannedPhase`, `PlannedWeek`, `PlannedWorkout`, `PlannedExercise`, `PlannedStep` and `StepTargets`, is one Version as the phone keeps it, and `SeasonPlans` the current one and the Draft waiting, as [Updates](#updates) describes.
  The rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#season-plans).
- `src/proposals.ts`: `Proposal`, a change to part of the Season Plan waiting for the Athlete's approval, with the Version it was drafted against, why, and each `WorkoutChange`: the Workout's ID before, null for one added, and the Workout as it will be, with the ID it will have, null for one removed.
  Its Workouts name their steps, exercises and reasons in its own `steps`, `targets`, `exerciseLists` and `workoutReasons`, as a Version's do in its `reasons`, since `reasons` is why the Proposal itself is made.
  The API never sends a Proposal these caps would refuse, so one oversized Proposal cannot stop every Update.
  `ApproveProposal` and `DeclineProposal` are the payloads `COMMAND_PAYLOADS` names `approveProposal` and `declineProposal`; the rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#proposals).
- `src/workout-options.ts`: `WorkoutOptions`, the checked ways to change one Workout by hand, each a `WorkoutOption`: its kind, `move`, `swap`, `share`, `shorten` or `ease`, the day the Workout would be on, the other Workout of a swap, the Workout's minutes and Training Load and its Week's once changed, `breaks`, the rules it would break, empty when it is offered, and for a shorten or an ease what it `becomes`.
  `ApplyWorkoutOption` is the payload of `applyWorkoutOption`, which names one of them and the ID of the change, and makes it at once; `UndoWorkoutChange` undoes one by that ID.
  `ChooseWorkoutOption` is the payload of `chooseWorkoutOption`, which the Coach and older phones send to draft one as a Proposal; the rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#workout-options).
- `src/scenarios.ts`: `Scenario`, what `POST /v1/scenarios` answers for the what-if in `ExploreScenario`, each a `ScenarioChange`: more or fewer hours of a Sport, a missed week, another Priority for a Goal Event, another strength session or less volume.
  Explored, it holds each `ScenarioWeek` from tomorrow, its `WeekTotals` before and after with the engine's reasons for a week that changes, only those in `WEEK_REASONS_FOR_PHONE` as a Version's, each `ScenarioGoalEvent`'s `GoalEventOutlook` before and after, Form that morning and the Forecast's range, confidence and Targets, the trade-offs the Scenario's season adds, and whether it can become a Proposal or why not; refused, it holds why, with the rules it would break.
  Nothing is kept, so the real Season Plan and the watch stay as they were, and asking again works it out again.
  `ProposeScenario` is the payload of `proposeScenario`, which names the what-if and the ID of the Proposal it drafts; the rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#scenarios).
- `src/error-identity.ts`: `errorIdentity`, what a log line or a crash report may say about an error: its class, its code and the fields it failed on, and those of its causes, never its message, which can hold SQL, a token or a person's own words.
  The backend's log lines and Sentry reports and the app's crash reports all use it, so the servers and the app make the same promise on [the privacy page](../../docs/getting-started/privacy.mdx#when-something-goes-wrong).
- `src/format.ts`: how every number and date reads, in the app and in what the Coach is given to quote, so the two always agree, as [the app's README](../../mobile/README.md#numbers-and-dates) describes.
- `src/pain.ts`: `ReportPain`, the payload of `reportPain`, what the Athlete says hurts: where, as a `PainArea` from a closed list, how much, as a `PainSeverity`, and whether it changes how they move, with no words of their own, since it is health data.
  The API eases the coming days with a Proposal and never names a diagnosis; the rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#pain).
  `painEasings` is the Training Engine's rule for Pain Reports, each one's Restriction, days and whether to see a professional, carrying on an earlier one's stricter Restriction, copied here so the app can say what to do with no signal; the engine's `pain.spec.ts` fails if the two ever differ.
  The engine cannot import it, since its own spec keeps it importing only its own files, so the copy is the app's at runtime and the backend's in that spec.
  `strictness` orders two Restrictions, so the app can tell which is stricter.
- `src/matches.ts`: `ActivityMatch`, what became of an Activity on a day an approved Season Plan covers, which each Activity in an Update carries as `match`: `matched` to a Workout without asking, `unmatched` and waiting for the Athlete, or their answer, `replaced`, `extra` or `not-training`.
  A matched or replacing one carries the Workout's ID and date and its `Comparison`: the whole Workout's time and Training Load, and each step's time, pace, power, heart rate and Training Load, each an `Amount` or an `InBand` with a `Verdict` of `under`, `on-target` or `over`, where under is shorter, slower or lower.
  `ExplainActivity` is the payload of `explainActivity`, the Athlete's answer to an unmatched Activity, and `MatchRefusal` names why one was refused.
  The phone keeps only which Workout an Activity carried out, for the Week view's done; the screens that show the rest add it.
  The rules are in [the `training` context's README](../../backend/domain/contexts/training/README.md#matching-activities-to-workouts).
- `src/coach.ts`: `AskCoach`, one message to the Coach, which `POST /v1/coach/messages` takes, with its ID and its Conversation's, both made on the phone, its text, up to `COACH_MESSAGE_LIMIT` characters.
  The answer streams back as server-sent events, each a `CoachEvent`: `working` at once, `text` with the answer once the Coach has written it, what it wrote after its last tool call, `tool` naming the `CoachTool` the Coach is using, `proposal` with the ID of a Proposal it drafted, which the next Update brings, `pain` with a Pain Report it drafted, shaped as `ReportPain`, which is kept only once the Athlete confirms it by sending `reportPain` with the same ID, `card` with a `CoachCard` of the Athlete's data the Coach chose to show beside its words, which replaces any earlier card of the turn, and last `done` with its `CoachEnding`: the turn's `CoachOutcome`, with the day the Spend Cap resets for `over cap`, or `answering` while an earlier request is still answering the same message, which the app sends again shortly.
  Sending a message again with the same ID gives back the answer kept for it, without asking the model again.
  `CoachTurn` is one message and its settled answer as an Update carries it: its IDs, when it was asked, the question, the answer, the outcome, the tools the Coach called, in order and as open text, the IDs of the Proposals it drafted, `painDrafts`, the Pain Reports it drafted for the Athlete to confirm, and `timeOffDrafts`, the time off it drafted for the Athlete to add, each empty from an API that came before them.
  Its `card` is the card it showed, as it was then, or null for none and from an API that came before cards.
  Its `insightId` names the Insight the Coach looked into on its own, unasked, when TrainWise rather than the Athlete sent the message, whose question is then TrainWise's words; it is null for the Athlete's own message, and from an API that came before it.
  Its `activityId` names the Activity whose Workout Review the turn is, unasked too: the review, and at most one later turn in the same Conversation adding what a rating changed; one the Spend Cap stopped comes as `over cap` with no answer, so the Activity can say so.
  The rules are in [the `coaching` context's README](../../backend/domain/contexts/coaching/README.md).
- `src/coach-cards.ts`: `CoachCard`, what the Coach shows of the Athlete's data beside its words, built by the server from a tool's answer in the same turn, never from the model's words: `WeekCard`, a Week's Workouts and Activities, planned against done, with the Phase and the Week's totals; `WorkoutCard`, one Activity against the Workout it carried out, step by step, with its effort; `ReadinessCard`, today's Readiness and each part against the Usual Range; and `ForecastCard`, a Goal Event's Forecast range with its Targets.
  Each holds values in their units, never words, so the phone draws them with its own formatter.
  The rules are in [the `coaching` context's README](../../backend/domain/contexts/coaching/README.md#cards).
- `src/conversations.ts`: `ConversationCommand`, the payload of `pinConversation`, `unpinConversation`, `archiveConversation`, `unarchiveConversation` and `deleteConversation`, the Conversation's ID, and `ConversationState`, what the Athlete did to one, each as when they did it, which an Update's last page carries for every pinned, archived or deleted one, up to `MOST_CONVERSATIONS`.
  The rules are in [the `coaching` context's README](../../backend/domain/contexts/coaching/README.md#pinning-archiving-and-deleting).
- `src/workout-reviews.ts`: `WorkoutReviewCommand`, the payload of `readWorkoutReview` and `dismissWorkoutReview`, the Activity's ID, and `WorkoutReviewState`, when the Athlete first read or dismissed one, which an Update's last page carries as `workoutReviews` for every one read or dismissed, up to `MOST_WORKOUT_REVIEWS`, to a phone that keeps Coach turns.
  The rules are in [the `coaching` context's README](../../backend/domain/contexts/coaching/README.md#workout-reviews).
- `src/race-weeks.ts`: `RaceWeek`, an A or B Goal Event's Race Week as an Update carries it: its days to go, how long it is likely to take, a `Pacing` for each Target, the IDs of the Taper's Workouts left, the Fuelling Checklist, each step a `FuellingStep`, and a race to `confirm` under pain, as [Updates](#updates) describes.
- `src/fuelling.ts`: `FuellingStep`, one step of fuelling by its code, when it comes and its numbers, which a Race Week's Fuelling Checklist and a long Workout's `fuelling` both hold, and `fuellingWords` and `fuellingCount`, its words for the app's screens and the Coach's tools alike, as `src/format.ts` is for numbers.
- `src/insights.ts`: `Insight`, something TrainWise noticed that the Athlete should know, as an Update carries it while it holds: its kind, its reason code and numbers, the `InsightSuggestion` it points at, the day it was raised, and whether it is a Win and notifies, as [Updates](#updates) describes, and `DismissInsight`, the payload of the Command that dismisses one on every phone, and `RaceResult`, how one race went, as an Update's `races` carries it.
- `src/forecasts.ts`: `Forecast`, a Goal Event's Forecast as an Update carries it: today and on the day, each a `ResultRange`, how sure TrainWise is, how likely each Target is, what it rests on, holds it back and would most help, each a `ForecastReason`, its weekly history, each a `ForecastWeek`, how the current Phase moved it, a `PhaseForecast`, and its Goal Event's Strong Point and Limiter, a `LimiterJudgement`, as [Updates](#updates) describes.
- `src/weekly-review.ts`: `WeeklyReview`, the look back on the Week judged and the Week just begun, as [Updates](#updates) describes.
- `src/updates.ts`: `UpdatePage`, one page of an Update, what changed for the signed-in Athlete, which `GET /v1/updates` answers.
- `src/imports.ts`: `ImportProgress`, how far the Import of the Athlete's history from Intervals.icu has got.
- `src/thresholds.ts`: `Thresholds`, the Athlete's Thresholds and Zones for running and cycling, exactly as Intervals.icu holds them, and `ThresholdChange`, one step of how they moved.
  `ThresholdProposal` is a Threshold that recent Activities show has likely moved, waiting for the Athlete: its Sport and `measure`, `power` or `pace`, the value now and the one `proposed`, in the Threshold's own unit, how sure TrainWise is, each `ThresholdEvidence`, an Activity and what it says, each `ZoneChange`, a Zone's ceiling before and after, the Workouts whose targets it sets, and the `provider` where the Athlete changes it, `intervals.icu`.
  `ApproveThresholdProposal` and `DeclineThresholdProposal` are the payloads `COMMAND_PAYLOADS` names `approveThresholdProposal` and `declineThresholdProposal`; approving changes no Threshold, since TrainWise follows the one set at Intervals.icu, and the rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#threshold-proposals).
- `src/providers.ts`: `IntervalsConnection`, whether the Athlete has connected Intervals.icu and since when, or that the Connection was lost and when, and the shapes of connecting: `IntervalsAuthorization`, where the app sends the Athlete to approve, `ConnectIntervals`, what came back, and `IntervalsRefusal`, why it did not connect.
  `HevyConnection`, `HevyAuthorization`, `ConnectHevy` and `HevyRefusal` are the same for Hevy, which the Athlete also connects through OAuth.
- `src/commands.ts`: `Command`, one change the Athlete made on the phone, `COMMAND_PAYLOADS`, each Command's name and the shape of its payload, and what `POST /v1/commands` takes and answers.
- `src/index.ts`: everything the package exports.

## Updates

The app keeps its own copy of the Athlete's data, so it opens with no signal.
An Update, as [`GLOSSARY.md`](../../GLOSSARY.md) names it, asks the API only for what changed since the last one.

`GET /v1/updates` answers with the first page of everything, and `GET /v1/updates?cursor=<cursor>` with what changed after the page that cursor came from.
Each page lists, per kind of record, the records to add or replace in full, and the IDs of records to remove.
An Activity changed at Intervals.icu, such as renamed, comes again in full, and one deleted there comes as its ID under `removed`.
When `hasMore` is true, the app asks again straight away with the page's cursor.
A page holds up to 1,000 records, so even a 10,000-Activity history arrives in 10 pages, well inside the API's 60 Updates a minute.
A 429 means the app asked too often: it tries again later and shows no failure.
Availability, the Chosen Sports and Interruptions come whole on every page instead, since there is one Availability and one set of Chosen Sports and an Athlete has few Interruptions, and one the Athlete removed simply stops arriving, so a reinstalled phone gets them back from its first page.
An Interruption carries its ID, type, dates, restriction, `easeBack` and `stillPossible` and nothing more, and the schema drops any other field the API might send.
Gear time off and `stillPossible` come only when the phone asks with `STILL_POSSIBLE_PARAMETER`, `stillPossible=1`, since an older build parses `type` against a list without `gear` and would refuse the whole page.

The Coach Settings come whole on every page too, `coachSettings`, null until the Athlete first changes one, when the phone uses `DEFAULT_COACH_SETTINGS`; `setCoachSettings` sends only those that changed, which TrainWise merges per field, with times as `HH:MM` on the phone's own clock.

Thresholds and Zones are small and change rarely, so each page carries them whole, rather than as changes: the phone replaces what it held with them.
They are null until TrainWise first copied them from Intervals.icu, and absent from an API older than them, when the phone keeps what it had.
`thresholdHistory` is how they moved, whole on an Update's last page: each `ThresholdChange`, a Sport, a `measure`, `pace`, `power` or `heart rate`, in the units `Thresholds` uses, the value and `setAt`, when it took that value, oldest first, the newest `MOST_THRESHOLD_CHANGES`, 200, at most.
A page without it, or an older API, leaves what the phone has; the rules are in [the `athletes` context's README](../../backend/domain/contexts/athletes/README.md#threshold-history).

Goal Events do not follow the cursor: every page carries all of the Athlete's Goal Events, `goalEvents`, and the phone replaces its own with them.
A Goal Event missing from the set has been removed, so the set needs no list of removed IDs that would only grow.
An Athlete may have at most 100 at once, which the planning context enforces, so the set stays smaller than one page of Activities.
A phone that missed a change, or was reinstalled, has them all after its next Update.
If that limit ever needs to rise much past 100, Goal Events should move to the cursor instead, with a time each one last changed.

Every request from the app names the phone's IANA time zone, such as `Europe/Amsterdam`, in its `Time-Zone` header, `TIME_ZONE_HEADER`, read from the system each time, so a phone that travelled names its new zone with its next request.
The API keeps it from each Update, as the Athlete's time zone, which [`athletes`](../../backend/domain/contexts/athletes/README.md#time-zone) describes; a zone it does not know is ignored, and the last good one stays.
A header rather than a Command, since only the latest zone matters: a Command queued on an offline phone could arrive after a newer zone and undo it, and the header needs nothing stored on the phone.

Only the local API reads `Test-Days-Ahead`, `TEST_DAYS_AHEAD_HEADER`, a whole number of days ahead to notice Insights at, which a development build sends from its Try a change screen, so an end-to-end flow can reach an Insight that waits for days; every other API ignores it.

Conversations with the Coach follow the cursor too: a phone that keeps them asks with `?coachTurns=1`, and a page then carries up to 50 of the Athlete's turns settled after it, `coachTurns`, in the order they settled, and the phone adds or replaces each by its ID.
A turn still being answered is not sent until it settles, and `hasMore` stays true while more settled turns wait, so a phone with a long history pages through it as it does through Activities.
A phone that does not ask gets no `coachTurns`, and its cursor keeps whatever place among them it held, so a phone updated later still gets every turn it never stored.
A phone holding a cursor from before the turns gets every one from its next page, since its cursor names no place among them; a page from an older API has no `coachTurns`, and the phone keeps what it has.

The cursor is opaque to the app, which stores it with the page's records in one transaction.
A phone that loses signal halfway carries on from the last page it stored, so the API must answer a repeated cursor with the same changes or later ones, never fewer.

A page carries `seasonPlans`, the current Season Plan, with when it was approved, and the newest Draft the Athlete has not declined, each null when there is none, and never the Versions before them.
It carries `notPlanned` on every page too, since it can change without either Version changing, such as when the Athlete undoes the change they declined.
A Version is only the Phases, Weeks and Workouts the screens show: each Workout's ID, the one a Match names, its day, Sport, kind, Workout Template, minutes, Training Load, Goal Event, main set and Zone, a run's or ride's steps, a strength Workout's Exercises, each Workout's reasons, the Week reasons the phone words and the season's trade-offs, but none of the engine's input, its Phases' reasons or the rest of its Weeks'.
Each Exercise, a `PlannedExercise`, is its key, such as `back-squat`, which the phone names as it names a Workout Template, its sets, the reps or seconds of each, whether on each side, its rest, and either the kilograms to lift or the reps to leave in reserve; it leaves out a catalogue Exercise's Hevy ID, which the phone knows from `@repo/strength`.
Dozens of strength Workouts in a season share a few lists of Exercises, so a Version carries each distinct list once, in `exerciseLists`, and a strength Workout names its list by its place there, `exerciseList`.
A strength Workout drafted before Exercises were structured, or from an older API, has no `exerciseList`.
An exercise from the Athlete's Exercise List also carries its `hevyTemplateId` and the catalogue Exercise it was `sizedFrom`, since the phone keys a change to it by that ID, and each Week carries its `loadLimit`, the Training Load it may still take, when it has one, so the phone can check a change against it.
A page also carries the Athlete's own `exerciseChanges` to strength Workouts from a week ago on, and `exerciseMarks`, the exercises they like and avoid, each whole on every page, and on its last page the `exerciseList` when TrainWise read it again since the copy the phone names as `?exerciseList=`, or null once it holds none.
In the same way a season has a few hundred steps but a few dozen distinct ones, so a Version carries each distinct step once, a `PlannedStep` in `steps`, and a run or ride names its own in order by their places there.
A step is its kind, its intensity and its minutes, left out when the step is the whole Workout, so steady Workouts of any length share one.
A set's repeats are the Workout's `intervals`: its work step is done that many times, and the recovery after it once fewer.
A step's bands in the Athlete's own numbers come from the Sport, the intensity and the Athlete's Thresholds, so a Version carries each distinct set once, a `StepTargets` in `targets`.
Nearly always there is one for each Sport and intensity, and a step reads the first there for its Workout's Sport and its intensity.
A Workout planned under other Thresholds than the rest keeps its own bands: a day kept from an earlier Version when a Draft is approved on a day already begun, or a Workout a Proposal changed after a new Threshold while the rest of the Version keeps the old one.
Such a step names its own by their place in `targets`, the step's own `targets`.
The first for each Sport and intensity are those of the Version's last Workouts, so a phone older than a step's own `targets` shows every Workout with the same bands as the last ones as the watch gets it, and is wrong only for the others.
Without such a Workout the Update is the same size as before.
With the two-event season's first run kept from a plan made before a 5% faster running Threshold, as current plan and Draft, it grows from 134,609 bytes, 19,650 gzipped, to 135,523, 19,764 gzipped.
An API older than steps leaves them out, and the Workout screen then shows the main set alone.
A run or ride longer than an hour carries its `fuelling`, each a `FuellingStep`, before, during and after, from the same table as a Race Week's Fuelling Checklist, as [the engine's README](../../backend/domain/engine/README.md#fuelling-a-workout) describes; strength, a Goal Event and a shorter Workout carry none.
It is sent with each Workout rather than once for the Version, since it needs no table of its own on the phone: the two-event season as both the current plan and the Draft grows from 135,160 bytes, 19,791 gzipped, to 185,600, 20,859 gzipped.
An API older than it leaves it out, and the Workout screen then shows no fuelling.
A Version's `tradeOffs` are what the season gives up and why, each a `PlannedTradeOff`: the engine's reason code, such as `goal-event-sport-added`, and the IDs and numbers it names, which the phone puts into words.
The code is open text, so a phone skips a trade-off it has no words for, and an API older than trade-offs leaves them out.
A Workout's `reasons` say why the Training Engine placed it: what it trains, why on its day, and why this hard and this long, each a `PlannedReason` of the same shape, from the codes the [engine's README](../../backend/domain/engine/README.md#why-each-workout) lists.
A Week's Workouts share their purpose, and many share their day and their effort, so a Version carries each distinct reason once, in `reasons`, and a Workout names its own in the engine's order by their places there.
A Week names its reasons the same way, only those in `WEEK_REASONS_FOR_PHONE`, today `long-too-short`, `no-session-fits`, six reasons a Week holds no strength, `strength-no-room`, `strength-trimmed`, `strength-time-off`, `strength-around-goal-event`, `strength-turned-back` and `strength-made-way`, and `mobility-no-room`, why a Week holds no mobility, which the phone has words for, so a season's dozens of Week limits do not ride along unread; they add 902 bytes, 181 gzipped, to the two-event season as both the current plan and the Draft.
A Week engine 1.19.0 or 1.20.0 planned may hold `strength-day-freed`, which the phone never got and the engine no longer makes, so it stays on the server and such a Week says nothing.
A Week an engine before 1.19.0 planned sends none of its strength reasons, since that engine said a Week had no room for strength even where time off, a race or the hard-share cap kept it out; it still sends `long-too-short`.
A Workout an engine before 1.5.0 planned has none, since its reasons said less and named a Goal Event by its name, and an API older than them leaves both out; the phone then says only what the Workout's template is for.
With them, the two-event season as both the current plan and the Draft comes to 135,125 bytes, 19,767 gzipped, of which the reasons take 33,854, 4,640 gzipped; the year-long one comes to 210,193, 30,062 gzipped.
The budget is 100 KB for a season as both the current plan and the Draft, counted gzipped, since Cloudflare gzips or Brotli-compresses JSON for a phone that accepts it, as iOS always does, and `wrangler dev` does the same locally.
The longest golden season, two-event, comes to 99,001 bytes, 14,750 gzipped, of which its steps and bands take about 6,700 and its Exercises about 2,900 before compression; the same plan stretched to a year comes to 158,845, 23,239 gzipped.
That is still too much to send again every few seconds while an Import runs.
So the phone sends back the IDs of the Versions it holds, as `heldSeasonPlans` writes them, in `?seasonPlans=`, and the API leaves `seasonPlans` out of a page while they still match.
A Version never changes once drafted, so matching IDs mean the phone has it all; a phone that sends nothing gets them on every page.
Each Version also carries its `format`, the shape it was sent in, and `SEASON_PLAN_FORMAT` here is raised whenever a Version gains a field or the API sends more of it, as format 2 sends the current one with the days before its first, so each build of the API and of the app knows the format it was built with.
The phone stores a Version's format as the lower of the one it came in and its own, since its schema drops any field newer than its build, and 0 for a Version without one.
Each Update then names two numbers: `?seasonPlanFormat=`, the lowest format the phone holds, and `?seasonPlanFormatKnown=`, its own.
The API leaves the Versions out only when the IDs match and the format held equals the lower of its own and the phone's, and sends them again when it differs, newer after a rollback too.
So a new field reaches every phone once whichever ships first: an API raised first sends a phone built before it nothing more, and sends its Versions again once the app that keeps the field arrives; an app raised first gets them again once the API sends the field.
A phone older than formats sends neither and is matched by IDs alone, as before, since it would drop the field anyway.
A kind or a Workout Template is any short word, so an engine that adds one never stops an older phone's Update; the phone names one it does not know by its Sport.
An API older than the field leaves it out, and the phone keeps what it has.

Every page also carries `deliveries`, each Workout TrainWise sent to Intervals.icu, or as a strength routine to Hevy, by the Workout's ID, with its day, `sending`, `sent` or `failed`, why it failed, and when it last changed.
They come whole rather than as changes, since only the coming week's are kept and each changes several times while it is sent, and a Delivery forgotten once its day has passed simply stops arriving.
A status or a reason is any short word, so a new one never stops an older phone's Update.

`missedWorkouts` come whole on every page too, each a Workout's ID and day, and once TrainWise answered it without a Proposal, its `reasons`, such as `skipped` with `why`: those of the current Season Plan, from its first day, which are the days the Plan tab shows.
A Workout an Activity took back after it was missed stops arriving, so the set needs no list of removed IDs, and it never grows past one season.
Both are absent from an older API, which leaves what the phone has.

`proposals` come whole on every page too: those the Athlete may still approve, drafted against the current Season Plan and not yet answered.
One approved, declined or drafted against an older Version stops arriving, so the set needs no list of removed IDs.
It is absent from an older API, which leaves what the phone has, and an older app drops the field, since a schema keeps only the fields it names.

`workoutOptions` come whole on an Update's last page, the one with `hasMore` false, since checking every option costs the API time; a page without them leaves what the phone has.
They are the [Workout Options](../../GLOSSARY.md) of each Workout from tomorrow to the end of next Week, at most 30 Workouts, each with its offered and left-out options.
An option no longer possible simply stops arriving, and a kind or a broken rule is any short word, so a new one never stops an older phone's Update.
It is absent from an older API.

`thresholdProposals` come whole on an Update's last page too, at most one per Sport and measure, since the evidence for them still arrives while an Import runs; a page without them leaves what the phone has.
One answered, or replaced by newer evidence, simply stops arriving, and a `measure` or a `confidence` is any short word, so a new one never stops an older phone's Update.
It is absent from an older API.

`raceWeeks` come whole on an Update's last page too, one for each A or B Goal Event from 7 days before it to the day itself, the soonest `MOST_RACE_WEEKS`, 10, so one whose Goal Event has passed simply stops arriving; a page without them leaves what the phone has.
A `Pacing` has one shape for a run and a ride, a run's pace and splits or a ride's most effort for each stretch of hours, with the other part empty, and its Sport, Target and basis, each fuelling step's code and when it comes, are any short word, so a new one never stops an older phone's Update.
A `zone` comes with its `zoneKind`, `pace`, `power` or `heart-rate`, the Athlete's Zones it counts in.
The phone counts the days to go from `date`, since it shows a Race Week on later days with no signal, and `daysToGo` is only what they were when the Update was made.
`confirm`, set when a Pain Report's Restriction covers the day, asks the Athlete whether they still race before the phone shows any pacing, and there is then no stretch pacing.
The phone keeps its own ticks, and words each fuelling step with `fuellingWords` from `src/fuelling.ts`, as the Coach's tools do, so both say the same: carbohydrate reads food first, a gel or a banana every 20 minutes, or half of one, by its `perTake`, with the grams an hour beside it, and with `practisedOnly` going above 60 g only as far as the Athlete has practised; drinking with `toThirst` reads as to thirst; and `fuellingCount` says the gels or bananas its `items` come to, such as "Take 8 gels or bananas".
It is general endurance guidance, never medical or dietary advice, and the phone says so; the rules and their sources are in [the engine's README](../../backend/domain/engine/README.md#race-week).
It is absent from an older API.

`forecasts` come whole on an Update's last page too, one `Forecast` for each Goal Event not yet past, soonest first, so one past or deleted simply stops arriving; a page without them leaves what the phone has.
A `Forecast` is never one number: `today` and `onTheDay` are each a `ResultRange`, the likely time with the fastest and slowest it may be, or both null when there is nothing to forecast from or the Goal Event is beyond what TrainWise can forecast, which `gaps` then says.
It carries the day it was worked out for, its `confidence`, how likely each Target is, and its `factors`, `gaps` and `improvements`, each a `ForecastReason`, a code and its numbers the phone words, and skips when it has no words for one.
`history` is how it stood at the end of each week, a `ForecastWeek`, oldest first and ending with the week of `day`, the last `MOST_FORECAST_WEEKS`, 104, at most.
`phase`, a `PhaseForecast`, is how the current Phase moved it: the Phase's kind and first day, whether it is built towards this Goal Event, `since`, the `ForecastWeek` it stood at when the Phase began, and how `today` and `onTheDay` moved since, `improved`, `held` or `slipped`, held for any move inside either range; it is null outside every Phase, and absent from an older API.
`judgement`, a `LimiterJudgement`, is the Goal Event's Strong Point and Limiter, each a `ForecastReason`, with what would help the Limiter, or, `waiting`, what judging still waits for; it is null for a Forecast worked out before the engine judged them, and absent from an older API.
Its confidence, outlooks and codes are any short word, so a new one never stops an older phone's Update.
The rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#forecasts), and how each is worked out in [the engine's README](../../backend/domain/engine/README.md#forecasting-a-goal-event).

`insights` come whole on an Update's last page too, each open `Insight`, oldest first, at most `MOST_INSIGHTS`, so one that passed simply stops arriving; a page without them leaves what the phone has.
An Insight's ID stays the same while it holds, and when what it noticed comes back within a week, so the phone notifies of each once.
One the Athlete dismissed stops arriving, also when it comes back under the same ID.
Its `kind`, such as `fatigue-rising`, and its `reason`, a code and its numbers, are words the phone words and skips when it has none for them, so a new kind never stops an older phone's Update.
`suggests` is null or names what it points at by its `kind` and ID: a `proposal` or a `threshold-proposal`, which the same Update carries while it waits; a kind the phone does not know, such as a Scenario later, is shown without its link.
`win` is true for a Win, one that says something went well, so the phone can show it apart from one that asks the Athlete to watch something, and `notifies` is false for a smaller Win, which waits for the Weekly Review rather than sending a Notification; from an older API they read as false and true.
The rules are in [the `coaching` context's README](../../backend/domain/contexts/coaching/README.md#insights), and each kind's in [the engine's README](../../backend/domain/engine/README.md#noticing-what-the-athlete-should-know).
It is absent from an older API.

`races` come whole on an Update's last page too, each A or B Goal Event raced in the last six weeks as a `RaceResult`: its ID, the result in seconds and the Forecast range it was raced against, or null with none, at most `MOST_RACE_RESULTS`, so the phone can show a race after its recap Insight passes; a page without them leaves what the phone has.

`weeklyReview` comes whole on an Update's last page too, the `WeeklyReview` of the Week before this one from the moment it is judged, early on Monday, until the next is, or null when there is none; a page without it leaves what the phone has.
Its ID is the same on every Update of that Week, so the phone notifies of it once, as `notifyWeeklyReview` in the Coach Settings allows.
It holds whether the Week was kept, the Training Load planned and done, rounded, the kind of the Phase holding it with how many of its Weeks judged so far were kept, the smaller Wins raised in it, each an `Insight` the phone may no longer hold, and how it moved each Goal Event's Forecast of today, `improved`, `held` or `slipped`.
`ahead` is the Week just begun: its Monday, the IDs of its Workouts, its hardest day, and the IDs of the waiting Proposals that change one of its days, which the same Update carries, empty when the Week is as accepted, since the Weekly Review itself asks for nothing.
The rules are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md#weekly-review).
It is absent from an older API.

`readiness` comes whole on an Update's last page too, worked out again as the page is made: today's judgement, `ready`, `go-easier` or `easy-only`, or null when there is too little to judge, its reasons, each a code with its numbers, and every part, each with its value, its Usual Range, where it sits, its Provider and how far it can be trusted, and, when another Provider's value of that day truly disagrees, that value as its `disagreement`, as [the engine's README](../../backend/domain/engine/README.md#readiness) describes.
Its `day` says which day it is for, so the phone shows one kept from an earlier day as that day's, never as today's.
`wellness` comes beside it, the Athlete's Wellness of the 7 days up to that day, oldest first, each value with its measure, Provider and whether it is plausible, for the week of each part the Readiness screen shows.
A part, reason, quality or measure is any short word, so a new one never stops an older phone's Update; the phone skips one it has no words for.
A Check-in's answer is a part of its own, named for its question, such as `energy`, with its `answer` and no value, and an answer worse than usual adds the reason `felt-worse`.
A phone asks with `?foreground=1` only while the app is in front, never from its background task, since only the Athlete opening the app may decide today's Check-in before last night's sleep has arrived; a background Update at 02:00 decides nothing.
`checkIn` comes beside them, today's Check-in while it has questions, or null when none is asked today, with its `day`, the last day it may be answered, its `questions` in the order to ask them, the `doubts` behind them, each a part measured `off`, and the `answers` so far; its questions and doubts are any short word too.
All three are absent from other pages and from an older API, which leave what the phone has.

`painReports` come whole on every page too, a `PainReport` each, the payload with the Athlete's own day: those of the last four weeks, which reach every earlier report the pain rule can carry on or count as lasting a week.
It is absent from an older API.

Every page also carries `import`, the Import as it stands right now rather than a change since the cursor, so the phone shows its progress with no signal and from any page.
It is `null` when there is no Import, such as before connecting Intervals.icu or after disconnecting, and the phone then forgets the one it kept.
An API older than the field leaves it out, which the phone takes as nothing to change.
While it says `running`, the phone asks for an Update every 5 seconds, which also brings in the Activities as the Import stores them.
It stops asking while offline, after a 429 it waits 30 seconds, and it stops once the count has not moved for 10 minutes, since the API's hourly sweep marks a stalled Import `failed` after 2 hours.

## Commands

An Update brings TrainWise's changes to the phone; a Command, as [`GLOSSARY.md`](../../GLOSSARY.md) names it, carries one change the Athlete made the other way.
The app saves the change on the phone at once and keeps its Command in an outbox until it has signal.

A Command has an `id`, a UUIDv7 made on the phone, a `name` from `COMMAND_PAYLOADS`, at most 64 letters, a `payload` of that name's shape, and `createdAt`, when the Athlete made it.
`POST /v1/commands` takes `{ commands }`, up to `COMMAND_BATCH_LIMIT`, in the order they were made, and answers `{ answers }`, one per Command and in the same order:

- `{ id, status: 'accepted' }`, or
- `{ id, status: 'refused', reason, message }`: `reason` for code, such as `invalid payload`, and `message` one sentence the app shows the Athlete.

The refusals any Command may get are in `COMMAND_REFUSALS`; a context's handler adds its own.

The same Command sent again gets the same answer and changes nothing, so the app may always send again when it is not sure an answer arrived.
When a Command fails with an error rather than a refusal, the answers stop before it, and the app sends it and the rest again later.
A new Command adds its name and payload to `COMMAND_PAYLOADS`, as [the sync context](../../backend/domain/contexts/sync/README.md#adding-a-command) describes.

## Goal Events

The app sends each change to a Goal Event as a [Command](#commands): `addGoalEvent`, `changeGoalEvent` or `removeGoalEvent`.
`AddGoalEvent` and `ChangeGoalEvent` carry every detail of the Goal Event, so a change says what it should be from now on rather than what to edit, and sending it twice gives the same result.
`RemoveGoalEvent` carries only its ID.
A field added to these payloads later is optional, and a change that leaves it out keeps the stored value.
Each payload refuses values no real Goal Event has, such as a distance over 2,000 km or a Target over 14 days, so a Command the database could not store is refused as `invalid payload` rather than failing.

A Target is either `finish`, simply finishing, or `time`, finishing within a number of seconds.
Every Goal Event has a minimum Target, which is `finish` when the Athlete has no time in mind, and may have a stretch Target, which must be a faster time than the minimum.
The date is a calendar date where the Goal Event is held, not a time, so it carries no time zone.
A Goal Event's course is its distance with `courseType`, how hilly it is, `flat`, `rolling`, `hilly` or `mountainous`, and `climbingMeters`, its total climbing in whole metres, which outweighs the type; each is null while the Athlete has not given it, for a run as for a ride.

The rules behind each refusal are in [the `planning` context's README](../../backend/domain/contexts/planning/README.md).

## The Export

`AthleteExport` is the Athlete's own copy of their training story for a range of Weeks, the Export, as [`GLOSSARY.md`](../../GLOSSARY.md) names it: each Week judged with its Weekly Review's look back, every Proposal drafted in it with what it changed, why and the answer, the Threshold Proposals answered, each Goal Event's Forecast week by week, and the Activities, each saying whether a Kept Week counted it.
`GET /v1/export?from=<day>&to=<day>` answers it for the Weeks holding both days, Monday to Sunday, and without them from the Week the Athlete joined to the one holding their today.

- **Versioned.** `version` is `EXPORT_VERSION`; unlike an Update, an Export is read by scripts the app never ships, so a change one could trip on makes a new version rather than an optional field.
- **Open words.** Every engine word, such as a reason's code or a Forecast's confidence, is a string, so an engine with a new word still makes a valid Export.
- **The Export Token.** `ExportTokenState` answers `GET /v1/export-token`, `MadeExportToken` answers `POST /v1/export-token`, the only answer that carries the token, and `POST /v1/export-token/renew` and `DELETE /v1/export-token` answer `ExportTokenState` too.
  A token lasts `EXPORT_TOKEN_DAYS`, 90, from when it was made or renewed, and opens `GET /v1/export` alone, as [the backend](../../backend/README.md#export-tokens) describes.

## Using it

```ts
import { Athlete } from '@repo/contracts'

const athlete = Athlete.parse(await response.json())
```

The schema and its type share a name, so `Athlete` is both the value you parse with and the type you get.

The API and the app both import it.

## Rules

- Times travel as ISO 8601 strings in UTC, since JSON has no date type.
- Calendar days, such as an Interruption's first and last day, travel as `YYYY-MM-DD` in the Athlete's own time zone, with no time.
- IDs travel as UUIDs, and a record the app makes gets its ID on the phone, as [`backend/AGENTS.md`](../../backend/AGENTS.md) says.
- Names come from [`GLOSSARY.md`](../../GLOSSARY.md), as everywhere else.
