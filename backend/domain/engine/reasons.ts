import type { ViolationCode } from './check'
import type { ForecastCode } from './forecast'
import type {
  PhaseReasonCode,
  ProposalReasonCode,
  Reason,
  TradeOffReasonCode,
  WeekReasonCode,
  WorkoutReasonCode,
} from './plan'
import type { ReadinessCode } from './readiness'
import type { ScenarioRefusal } from './scenario'

/*
 * What every code the Training Engine gives means, with the params it
 * carries: the one place they are written down, which the Coach's instructions
 * read. Each table satisfies a Record of its codes, so
 * a code added without a meaning, or a meaning left for a code removed, fails
 * to compile.
 */

/** What a reason means, with the params it carries. */
export interface ReasonMeaning {
  readonly params: readonly string[]
  readonly says: string
}

/** What each reason a Workout carries means: what it trains, why it is on its day, why it is as hard and as long as it is, and how it changed. */
export const WORKOUT_REASONS = {
  purpose: {
    params: ['phase', 'weekKind', 'week', 'weeks', 'goalEvent'],
    says: 'Its Phase, the kind of Week, the Week’s place in the Phase, and the Goal Event this part of the season builds towards, when there is one',
  },
  'goal-event': {
    params: ['goalEvent', 'priority'],
    says: 'It is the Goal Event itself, on its own day',
  },
  'hard-session': {
    params: ['number', 'of'],
    says: 'One of the Week’s hard sessions',
  },
  opener: {
    params: ['goalEvent', 'days'],
    says: 'The short hard session that opens the legs, this many days before the Goal Event',
  },
  'long-session': {
    params: ['share'],
    says: 'The Week’s long session, aiming at this share of the Sport’s minutes before limits and trimming',
  },
  'long-session-trimmed': {
    params: ['least'],
    says: 'The Week’s long session, which the Week’s limits trimmed under its least',
  },
  'easy-session': { params: [], says: 'Easy volume' },
  'cross-training': {
    params: ['sport'],
    says: 'A Sport the Athlete has no history in, which a Restriction leaves them',
  },
  'preferred-day': {
    params: ['weekday'],
    says: 'One of the Athlete’s training days, from their Availability',
  },
  'double-day': {
    params: ['weekday'],
    says: 'One of their double days, shared with another session',
  },
  'long-day': {
    params: ['weekday', 'wanted'],
    says: 'Where the long session goes: Sunday for a run and Saturday for a ride, or the nearest day that allows it',
  },
  'hard-days-apart': {
    params: ['days'],
    says: 'The fewest days between it and another hard or long session or a Goal Event, the Week before’s last day too',
  },
  'strength-on-hard-day': {
    params: [],
    says: 'Strength as a hard day’s second session',
  },
  'strength-away-from-key-days': {
    params: [],
    says: 'Strength on an easy day that comes before no hard or long session or Goal Event',
  },
  'strength-before-long-session': {
    params: [],
    says: 'Strength on an easy day before a long session, since no day before no key session was free',
  },
  'mobility-session': {
    params: ['after'],
    says: 'Short mobility, which the Athlete chose, on a day with no other Workout, `after` rest, or after an easy session, `after` easy',
  },
  'around-goal-event': {
    params: ['goalEvent', 'days'],
    says: 'The days before (negative) or after a Goal Event, which keep it easy, short or free of running',
  },
  'easy-restart': {
    params: ['interruption', 'pain', 'days'],
    says: 'The easy days after time off, `interruption`, or after a Pain Report, `pain`',
  },
  intensity: {
    params: ['intensity', 'zone', 'by'],
    says: 'The main set’s intensity and the Athlete’s own Zone it sits in, by `power`, `pace` or `heart-rate`, when known',
  },
  'intervals-grow': {
    params: ['repeats', 'workMinutes', 'progress'],
    says: 'A hard session’s work, grown from the shortest the kind of session allows in the Phase’s first Week (0) to its longest in the last (1)',
  },
  'week-load': {
    params: ['share', 'target'],
    says: 'An easy or long session’s length, worked out from the Week’s target Training Load, `target`, and `share` is that target against the training level, the Week’s usual load as progression describes. The target is the kind of Week’s load scaled to the days left to train in it, then held under the load limit less what was already done that Week, so 0.8 is 80% of the level, or 20% below it, and 1.07 is 7% above it; a share below 1 can mean a lighter Week, fewer days to train, or a Week held under the load limit',
  },
  'shortest-session': {
    params: ['minutes'],
    says: 'An easy session of the least minutes a session has, `minutes`, the only Workout of a Week that would otherwise hold none: its target was under one session, or trimming to the load limit or the Athlete’s hours took every session out',
  },
  'long-capped': {
    params: ['most', 'goalEvent'],
    says: 'A long session held at its most minutes: those the Goal Event it builds towards needs, `goalEvent`, or else the most for any long session',
  },
  'run-capped': {
    params: ['most', 'longest'],
    says: 'A run held to at most `most` minutes, since runs get longer in small steps: 10% over `longest`, the longest run of the 30 days before it in minutes, races left out, or the shortest session when that is under it or there was none, 0',
  },
  'work-capped': {
    params: ['share'],
    says: 'A hard run’s work held to this share of the Week’s running',
  },
  'hard-shortened': {
    params: ['mostShare'],
    says: 'Shortened so the hard sessions hold at most this share of the Week',
  },
  restriction: {
    params: ['interruption', 'pain', 'restriction'],
    says: 'Easy and short because of a Restriction, from time off, `interruption`, or from a Pain Report, `pain`',
  },
  'sports-still-possible': {
    params: ['interruption', 'kind', 'sports'],
    says: 'The day falls in time off, `interruption`, of that `kind`, that leaves the Athlete only these `sports`, a comma-separated list that may be empty, so only those are planned, one session a day unless only gear is out',
  },
  'no-threshold': {
    params: ['sport'],
    says: 'By feel, since the Athlete has no Threshold in the Sport',
  },
  moved: {
    params: ['from'],
    says: 'Moved by hand from that day, through a Workout Option',
  },
  swapped: {
    params: ['from'],
    says: 'Swapped by hand with the Workout on its day, coming from that day',
  },
  shortened: {
    params: ['from'],
    says: 'Shortened by hand from that many minutes',
  },
  eased: {
    params: ['from'],
    says: 'Made easier by hand, from the kind of session `from` names',
  },
  'builds-back': {
    params: ['ceiling'],
    says: 'Trimmed under this load limit after a change took load from an earlier Week, so the load builds back gradually',
  },
  'confirm-race': {
    params: ['pain', 'reportedOn'],
    says: 'A Goal Event inside the Restriction of the Pain Report made that day, so ask whether the Athlete still races',
  },
  rescheduled: {
    params: ['from'],
    says: 'A Missed Workout from that day, put in this Workout’s place',
  },
  'makes-room': {
    params: ['from'],
    says: 'Shortened from that many minutes, so a Missed Workout put later in the Week adds nothing to it',
  },
  'eased-for-readiness': {
    params: ['from', 'judgement'],
    says: 'Made easier for today’s Readiness, `judgement`, from the kind of session `from` names; TrainWise offered it, the Athlete did not choose it',
  },
  'shortened-for-readiness': {
    params: ['from', 'judgement'],
    says: 'Shortened for today’s Readiness, `judgement`, from that many minutes; TrainWise offered it, the Athlete did not choose it',
  },
  'swapped-for-readiness': {
    params: ['from', 'judgement'],
    says: 'Swapped for today’s Readiness, `judgement`, with the Workout on its day, coming from that day; TrainWise offered it, the Athlete did not choose it',
  },
  recovering: {
    params: ['goalEvent', 'until'],
    says: 'Made an easy, shorter session to recover from racing that Goal Event, whose recovery lasts until that day',
  },
  'exercise-sized-from': {
    params: ['exercise', 'title', 'from'],
    says: 'The Exercise `exercise`, called `title` in the Athlete’s Hevy list, is one TrainWise has no rule for, so its sets, reps and rest are those of `from`, the catalogue Exercise closest to it by Hevy’s muscle group, then lifted with a weight or not, then equipment; its weight comes from its own history',
  },
  'threshold-test': {
    params: ['sport', 'measure', 'days', 'held'],
    says: 'A Threshold Test in place of the hard session planned that day, since the Threshold, `measure` in `sport`, was set `days` days ago, or on a day the Provider does not say when absent, and recent Activities have not shown where it is, or, when `held` is none, since the Athlete’s rides have power but they have no such Threshold yet; a ride’s 20 minutes as hard as the Athlete can hold, or a run’s 30-minute time trial, whose last 20 minutes count, each paced by feel with no targets',
  },
  'room-for-test': {
    params: ['from', 'on'],
    says: 'Shortened from `from` minutes, five at a time and never below 30, so the Threshold Test on `on` fits the Week within the Athlete’s hours and load limit',
  },
  'exercise-liked': {
    params: ['title', 'from'],
    says: 'The Athlete likes `title` from their Hevy list, so it takes the place of `from`, the catalogue Exercise closest to it, sized from it',
  },
  'exercise-avoided': {
    params: ['exercise', 'instead'],
    says: 'The Athlete avoids `exercise`, so it is never planned; `instead` is the closest catalogue Exercise they do not avoid and the session does not already hold, or empty when none is, and the session goes without',
  },
  'exercises-yours': {
    params: [],
    says: 'The Athlete changed this strength Workout’s Exercises themselves, swapping, reordering or changing sets and reps within each Exercise’s range; a later Version planning the Workout alike keeps their change',
  },
} as const satisfies Record<WorkoutReasonCode, ReasonMeaning>

/** What each trade-off of a Season Plan means: what the season gives up, and why. */
export const TRADE_OFF_REASONS = {
  'goal-event-in-the-past': {
    params: ['goalEvent'],
    says: 'The Goal Event has passed, so the plan leaves it out',
  },
  'goal-event-during-interruption': {
    params: ['goalEvent', 'interruption', 'pain'],
    says: 'The Goal Event falls inside time off, `interruption`, so the plan leaves it out until one of them moves; inside a Pain Report’s Restriction alone, `pain`, it stays in the plan instead',
  },
  'no-goal-event': {
    params: ['weeks'],
    says: 'With no Goal Event, the plan builds a base for this many Weeks in the Sport trained most',
  },
  'no-sport-known': {
    params: [],
    says: 'No recent training and no Goal Event, so the plan has no Sport to train yet',
  },
  'goal-event-sport-added': {
    params: ['goalEvent', 'sport'],
    says: 'The plan trains this Sport too, which the Athlete did not choose, because this Goal Event is in it',
  },
  'strength-needs-gym': {
    params: [],
    says: 'No strength in this plan, which an engine before bodyweight strength made for an Athlete without a gym; a new plan adds bodyweight strength',
  },
  'anchored-on-lower-priority': {
    params: ['goalEvent', 'priority'],
    says: 'The end of the season builds towards this B or C Goal Event, since no A Goal Event comes after it',
  },
  'a-events-compete': {
    params: ['first', 'second', 'daysApart'],
    says: 'Two A Goal Events this many days apart: the recovery after the first or the taper before the second is cut short, so the second is raced on the fitness built for the first',
  },
  'a-events-same-week': {
    params: ['first', 'second'],
    says: 'Two A Goal Events in one Week, so the plan builds towards the first',
  },
  'goal-events-weighed': {
    params: ['first', 'second', 'daysApart', 'by'],
    says: 'Two Goal Events this many days apart, too close for the recovery after the first and the taper before the second both to fit, weighed `by`: `priority`, the first outranks the second, so it keeps its whole recovery and the second’s taper takes what is left; `same-sport`, equal Priority in one Sport, so the same legs recover in full before the second gets any taper; `other-sport`, equal Priority in different Sports, so the first keeps one Week of recovery and the second’s taper takes as much of the rest as it wants',
  },
  'recovery-cut-short': {
    params: ['goalEvent', 'weeks', 'wanted', 'for'],
    says: 'The recovery after this Goal Event lasts this many Weeks instead of the Weeks it `wanted`, to fit the Goal Event `for` that comes after it; 0 means none, and a plan before 1.23.0 names no `for`',
  },
  'taper-cut-short': {
    params: ['goalEvent', 'weeks', 'wanted', 'for'],
    says: 'The taper before this Goal Event lasts this many Weeks instead of the Weeks it `wanted`: with `for`, to keep the recovery after that Goal Event, and 0 means it is raced in the last Week of that recovery, with no taper of its own; without `for`, since the plan starts too late for more',
  },
  'event-during-recovery': {
    params: ['goalEvent', 'after'],
    says: 'The Goal Event falls in the recovery after the Goal Event `after`, which is not interrupted for it',
  },
  'b-event-in-taper': {
    params: ['goalEvent', 'before'],
    says: 'This B Goal Event falls in the taper before the higher Goal Event `before`, which keeps its whole taper, so the B gets no lighter Week of its own and is raced on a taper that already eases',
  },
  'until-cleared': {
    params: ['interruption', 'from'],
    says: 'Time off from that day that lasts until the Athlete ends it in the app, so nothing is planned from then on',
  },
} as const satisfies Record<TradeOffReasonCode, ReasonMeaning>

/** What each reason a Phase carries means. */
export const PHASE_REASONS = {
  'worked-back-from': {
    params: ['goalEvent'],
    says: 'The Phase is worked back from this Goal Event: its taper, then peak, then build, and base with the Weeks left',
  },
  'short-preparation': {
    params: ['goalEvent', 'weeks'],
    says: 'Only this many Weeks to prepare for the Goal Event, its own included, so build and peak are shorter than usual',
  },
  'after-goal-event': {
    params: ['goalEvent'],
    says: 'Recovery after this Goal Event, well under the training level, which comes back a little lower after it',
  },
} as const satisfies Record<PhaseReasonCode, ReasonMeaning>

/** What each reason a Week carries means: how much it aims for, what limits it, and what it holds or leaves out. */
export const WEEK_REASONS = {
  'started-from-history': {
    params: ['weeklyLoad'],
    says: 'The plan starts its training level, the weekly Training Load its Weeks aim from, at this average weekly Training Load of the Athlete’s weeks before the plan',
  },
  'no-recent-training': {
    params: ['weeklyLoad'],
    says: 'Too little recent training, this average weekly Training Load, so the plan starts instead from its floor load, the least it plans for any Athlete',
  },
  progression: {
    params: ['growth'],
    says: 'A loading Week, aiming this much above the training level, so 1.07 is 7% above it; the level is the Training Load of the last full loading Week, or where the plan started before there is one',
  },
  'recovery-week': {
    params: ['share'],
    says: 'A recovery Week after the loading Weeks before it, aiming at this share of the training level, so 0.65 is 65% of it',
  },
  'peak-hold': {
    params: [],
    says: 'A peak Week, holding the training level rather than growing it',
  },
  taper: {
    params: ['share'],
    says: 'A taper Week before a Goal Event, aiming at this share of the training level and keeping the hard sessions while cutting easy volume',
  },
  'b-event-mini-taper': {
    params: ['goalEvent'],
    says: 'The Week of this B Goal Event, aiming somewhat under the training level in place of the loading, peak or recovery Week it would have been, with the days just before and after the race easy',
  },
  'ramp-capped': {
    params: ['ceiling', 'busiest'],
    says: 'The Week would have aimed past its load limit, `ceiling`, so it aims at the limit instead. The limit is TrainWise’s own cautious choice, not a proven line between safe and unsafe: a little above `busiest`, the busiest of the Weeks just before it, unless a Week back after time off takes it from the training before that instead (restart-capped), and it is never under a small floor load, so `ceiling` can sit below `busiest`',
  },
  interruption: {
    params: ['days'],
    says: 'This many of the Week’s days are time off, so it holds nothing on them and aims lower',
  },
  'restart-capped': {
    params: ['cap', 'busiestBefore', 'daysOff'],
    says: 'A Week back after `daysOff` days of time off, held under `cap`, a share of `busiestBefore`, the busiest Week before the time off, so it never holds more than the Athlete was doing. After 6 to 28 days off, each Week carries it until training is back in full, in two easy steps of 50% and then 75%',
  },
  'hard-sessions-reduced': {
    params: ['wanted', 'planned'],
    says: 'Only `planned` of the `wanted` hard sessions fit, since too few of the Week’s days could take one: a hard session needs a training day that allows its Sport, is not kept easy after time off or a Pain Report or by a Restriction, holds no long session, and is not the day after a long session, the first day after a Week that ended on a key day, or one of the days kept easy just before and after a Goal Event, which are more after an A race than after a B or C; and it keeps a day apart from the other hard sessions',
  },
  'hard-share-capped': {
    params: ['wanted', 'planned', 'mostShare'],
    says: 'Only `planned` of the `wanted` hard sessions fit, since the hard sessions may hold at most `mostShare` of the Week’s target Training Load even at their shortest',
  },
  'rest-already-taken': {
    params: ['days'],
    says: 'Would have been a recovery Week, but this many days of time off just before already gave that rest, so it is a loading Week',
  },
  'already-done': {
    params: ['trainingLoad'],
    says: 'The plan starts partway through this Week, and the Training Load the Athlete already did in it counts towards its limit',
  },
  'strength-no-room': {
    params: ['from'],
    says: 'No strength this Week: no day could take it, each holding a long session, a Goal Event or a hard session it cannot share, or coming the day before a hard session or a Goal Event; `from` is the weekday the plan starts, in its first Week',
  },
  'strength-trimmed': {
    params: ['limit', 'minutes', 'most'],
    says: 'No strength this Week: the Week was over its load limit, `limit` load, or over the Athlete’s hours, `limit` hours, holding `minutes` of at most `most`, and strength was trimmed out',
  },
  'strength-time-off': {
    params: ['interruption', 'pain', 'kind'],
    says: 'No strength this Week, since time off of this `kind`, such as injury or holiday, or a Pain Report, `pain`, takes the day it would have had',
  },
  'strength-around-goal-event': {
    params: ['goalEvent'],
    says: 'No strength this Week, since the days just before and after this Goal Event stay free of it',
  },
  'strength-turned-back': {
    params: [],
    says: 'No strength this Week: the only days it could take, before a long session or a day freed when hard sessions were capped, would have cost a long or hard session or too much load',
  },
  'strength-made-way': {
    params: [],
    says: 'No strength this Week: it would have been the Week’s only Workout, so the Week holds riding or running in its place',
  },
  'long-too-short': {
    params: ['sport', 'minutes', 'least'],
    says: 'No long session in this Sport this Week: it would have had only `minutes`, under the `least` minutes a long session needs, so the time went to easy sessions',
  },
  'no-long-before-b-race': {
    params: ['goalEvent'],
    says: 'No long session before this B Goal Event in its Week, since the race is the Week’s long effort',
  },
  'trimmed-to-ceiling': {
    params: ['from', 'to'],
    says: 'Trimmed from `from` to `to` Training Load to stay under the Week’s load limit',
  },
  'sport-capped': {
    params: ['sport', 'from', 'to', 'busiest'],
    says: 'Time off left only some Sports this Week, so `sport` was trimmed from `from` to `to` Training Load: 10% over `busiest`, its busiest Week of the four before, since a Sport grows only so fast safely',
  },
  'trimmed-to-availability': {
    params: ['from', 'to'],
    says: 'Trimmed from `from` to `to` minutes to fit the Athlete’s hours',
  },
  'no-session-fits': {
    params: ['limit'],
    says: 'No Workout this Week, though a day could take one: even one easy session of the least minutes would pass the `limit`: `load` for the load limit, less what was already done that Week, `hours` for the Athlete’s hours on the days left in it, or `days` when none of the Athlete’s days takes one of their Sports, such as days kept free of running after a race',
  },
  'mobility-no-room': {
    params: ['limit'],
    says: 'No mobility this Week, which the Athlete chose: `limit` days when no day without a Goal Event, a Restriction beyond easy-only or a hard, long or strength session could take it, or `limit` hours when the Week’s other Workouts left too few of the Athlete’s minutes',
  },
} as const satisfies Record<WeekReasonCode, ReasonMeaning>

/*
 * Whether each Week reason says what the Week holds, judged on its Workouts
 * as the engine filled them, rather than what it aims for and why, which
 * comes from the inputs and the Weeks before it.
 */
const SAYS_WHAT_IT_HOLDS = {
  'started-from-history': false,
  'no-recent-training': false,
  progression: false,
  'recovery-week': false,
  'peak-hold': false,
  taper: false,
  'b-event-mini-taper': false,
  'ramp-capped': false,
  interruption: false,
  'restart-capped': false,
  'rest-already-taken': false,
  'already-done': false,
  'hard-sessions-reduced': true,
  'hard-share-capped': true,
  'strength-no-room': true,
  'strength-trimmed': true,
  'strength-time-off': true,
  'strength-around-goal-event': true,
  'strength-turned-back': true,
  'strength-made-way': true,
  'long-too-short': true,
  'no-long-before-b-race': true,
  'trimmed-to-ceiling': true,
  'trimmed-to-availability': true,
  'sport-capped': true,
  'no-session-fits': true,
  'mobility-no-room': true,
} as const satisfies Record<WeekReasonCode, boolean>

/**
 * The reasons of a Week whose Workouts a change moved, added or removed that
 * still hold: what it aims for and why. Those saying what it holds go, as
 * does a code this engine no longer gives, since the engine judged them on
 * the Workouts and days it filled, which the Week no longer has, and cannot
 * judge them again from the Week alone.
 */
export const weekReasonsAfterChange = (reasons: readonly Reason[]): Reason[] =>
  reasons.filter(
    ({ code }) =>
      (SAYS_WHAT_IT_HOLDS as Partial<Record<string, boolean>>)[code] === false
  )

/** What each reason a Proposal carries means: why TrainWise drafted it. Readiness's own reasons are in READINESS_REASONS. */
export const PROPOSAL_REASONS = {
  moved: {
    params: ['from'],
    says: 'The Athlete chose to move the Workout on that day',
  },
  swapped: {
    params: ['from', 'to'],
    says: 'The Athlete chose to swap the Workouts on these two days',
  },
  shortened: {
    params: ['from'],
    says: 'The Athlete chose to shorten a Workout of this many minutes',
  },
  eased: {
    params: ['from'],
    says: 'The Athlete chose a lighter version of a Workout of the kind `from` names',
  },
  'pain-eased': {
    params: [
      'pain',
      'area',
      'severity',
      'movement',
      'restriction',
      'from',
      'until',
    ],
    says: 'The Athlete reported pain in `area`, of `severity`, that `movement` how they move, so from `from` until `until` their training keeps to `restriction`: no-training, no-running, easy-only or easy-cycling-only',
  },
  'pain-lengthened': {
    params: ['pain'],
    says: 'An earlier Pain Report’s Restriction asked for longer, so it still applies',
  },
  'see-a-professional': {
    params: [],
    says: 'The pain is severe, changes how they move, is in the chest or keeps coming back, so they should have a professional look at it',
  },
  'missed-workout': {
    params: ['date', 'sport', 'kind', 'resolution', 'to', 'goalEvent', 'why'],
    says: 'A Workout the Athlete missed on `date`, and how it is answered: `reschedule` puts it as planned in place of an easy session on `to`, `replace` puts a shorter version there, and `skip` leaves it out, `why` being `not-made-up` for an easy session, strength or a Goal Event, which is never made up, or `no-room` when no later easy session of its Sport in its Week could take it; a missed session is never crammed into the rest of the Week',
  },
  skipped: {
    params: ['why'],
    says: 'On a Missed Workout every answer skipped, so no Proposal was drafted; `why` as for missed-workout',
  },
  readiness: {
    params: ['judgement', 'day'],
    says: 'That day’s Readiness said `judgement`, go-easier or easy-only, so TrainWise offers an easier day',
  },
  'easier-day': {
    params: [
      'change',
      'sport',
      'kind',
      'date',
      'from',
      'minutes',
      'to',
      'withSport',
      'withKind',
    ],
    says: 'What the easier day changes: `eased` makes today’s Workout an easy one of `minutes`; `shortened` takes it from `from` to `minutes`; `swapped` moves it to `to` and brings that day’s Workout of `withSport` and `withKind` to today; `trimmed` shortens a later long session on `date` from `from` to `minutes` so the load builds back gradually',
  },
  scenario: {
    params: [
      'change',
      'sport',
      'hours',
      'weekOf',
      'goalEventId',
      'priority',
      'share',
      'focus',
    ],
    says: 'Made from a what-if the Athlete explored, `change`: `sport-hours` adds `hours` a Week of `sport`, or takes them away when negative; `miss-week` trains nothing in the Week of `weekOf`; `goal-event-priority` gives the Goal Event `goalEventId` the priority `priority`; `another-strength` adds a strength session a Week; `less-volume` aims each Week at `share` of its usual Training Load; `strength-focus` builds every strength session for the Strength Focus `focus`',
  },
  'exercises-changed': {
    params: ['added', 'removed'],
    says: 'The Exercises of one strength Workout changed at the Athlete’s request: `added` are the keys of those it gains and `removed` of those it loses, each comma-separated and empty when none; the engine prescribed each new one, and the Workout keeps its day, minutes and Training Load',
  },
  'more-availability': {
    params: ['from', 'to', 'weekOf', 'share'],
    says: 'In each of the two Weeks up to the one starting `weekOf`, the Athlete did at least `share` of the planned Training Load, so they likely have more time than their Availability gives: accepting raises it from `from` to `to` hours a Week and plans the coming Weeks for it',
  },
  'race-recovery': {
    params: [
      'goalEvent',
      'sport',
      'minutes',
      'shortUntil',
      'until',
      'noRunningUntil',
    ],
    says: 'The Athlete raced that Goal Event in `sport`, taking that many `minutes`, so their sessions of that Sport are easy, no longer than the shortest easy session until `shortUntil` and than the usual easy one until `until`, and after a run there is no running until `noRunningUntil`; it is sized to how long the race took, and a later Goal Event and its Taper stay as the Season Plan weighed them',
  },
  'threshold-test': {
    params: ['sport', 'measure', 'days', 'on', 'held'],
    says: 'The Threshold, `measure` in `sport`, was set `days` days ago, or on a day the Provider does not say when absent, and recent Activities have not shown where it is, or, when `held` is none, the Athlete’s rides have power but they have no such Threshold yet, so TrainWise offers a Threshold Test in place of the hard session on `on`; a completed test run hard, near the threshold heart rate, is enough on its own for a Threshold Proposal, which the Athlete still accepts or declines',
  },
  'out-of-interruption': {
    params: ['interruption', 'day'],
    says: 'The Athlete said they can train on `day` though it is inside the Interruption `interruption`, so accepting takes that day out of it, shortening it or splitting it in two, and the Training Engine checked the change against the Interruption as it would be',
  },
} as const satisfies Record<ProposalReasonCode, ReasonMeaning>

/** What each reason of Readiness means, on its own or on a Proposal it led to. */
export const READINESS_REASONS = {
  off: {
    params: ['part', 'position'],
    says: 'This part sits outside the Athlete’s usual range, `position` it, on the side that means less recovered',
  },
  'far-off': {
    params: ['part', 'position'],
    says: 'This part sits outside the usual range, `position` it, by more than half the range’s width',
  },
  'held-off': {
    params: ['part', 'days'],
    says: 'The resting heart rate or HRV has been off on each of the last this many days',
  },
  'rest-if-unwell': {
    params: [],
    says: 'Ease off, and take time off if they feel unwell; it never names an illness',
  },
  'too-little-to-judge': {
    params: [],
    says: 'Nothing measured today against a usual range, so Readiness judges nothing',
  },
  'felt-worse': {
    params: ['part'],
    says: 'The Athlete answered this Check-in question worse than usual or that it hurts, which counts only alongside a measured part off',
  },
} as const satisfies Record<ReadinessCode, ReasonMeaning>

/** What each factor, gap and improvement of a Forecast means: what it rests on, what holds it back, and what would most help. */
export const FORECAST_REASONS = {
  'recent-efforts': {
    params: ['sport', 'days'],
    says: 'Rests on this many days of hard efforts in the Sport in recent weeks',
  },
  threshold: {
    params: ['sport', 'days'],
    says: 'Rests on the Athlete’s Threshold in the Sport, set this many days ago when known',
  },
  fitness: {
    params: ['today', 'onTheDay', 'move'],
    says: 'Rests on Fitness, `today` now and `onTheDay` by the Goal Event if the plan is followed, which moves the result on the day by the share `move`, positive being faster',
  },
  'plan-followed': {
    params: ['done', 'due'],
    says: 'The Athlete did `done` of `due` planned Workouts in recent weeks',
  },
  'weeks-to-go': {
    params: ['weeks'],
    says: 'This many weeks to the Goal Event, so the range on the day is wider than today’s',
  },
  course: {
    params: [
      'sport',
      'meters',
      'climbingMeters',
      'courseType',
      'leastMeters',
      'mostMeters',
    ],
    says: 'Rests on the course as the Athlete gave it: `meters` long, climbing `climbingMeters` in all when given exactly; given as a course type, `courseType`, it climbs between `leastMeters` and `mostMeters` instead',
  },
  weight: {
    params: ['kilograms'],
    says: 'Rests on the Athlete’s weight, as the Provider holds it, which a ride carries up its climbs',
  },
  races: {
    params: ['sport', 'races', 'faster'],
    says: 'Rests on this many of the Athlete’s recent races in the Sport, which went faster than their training said by the share `faster`, negative being slower, so the result moves by as much',
  },
  'goal-event-passed': {
    params: [],
    says: 'The Goal Event has passed, so there is no forecast',
  },
  'beyond-model': {
    params: ['sport', 'mostMeters', 'leastMeters', 'mostHours'],
    says: 'Outside what TrainWise forecasts well: with `mostMeters`, a run longer than that gets no forecast; with `mostHours` alone, a ride longer than that many hours gets none; with `leastMeters` and `mostHours`, a run shorter than that or longer than that many hours gets a less sure one',
  },
  'no-recent-efforts': {
    params: ['sport', 'days'],
    says: 'No hard efforts in the Sport in the last this many days',
  },
  'few-recent-efforts': {
    params: ['sport', 'days', 'needed'],
    says: 'Only this many days of hard efforts in the Sport in recent weeks, of the `needed` it wants',
  },
  'no-power': {
    params: ['sport', 'rides'],
    says: 'This many recent rides had no power',
  },
  'no-threshold': {
    params: ['sport'],
    says: 'No Threshold in the Sport yet',
  },
  'threshold-old': {
    params: ['sport', 'days'],
    says: 'The Threshold in the Sport was set this many days ago, so it may be out of date',
  },
  'threshold-age-unknown': {
    params: ['sport'],
    says: 'TrainWise does not know when the Threshold in the Sport was set',
  },
  'short-history': {
    params: ['days', 'needed'],
    says: 'Only this many days of training history, of the `needed`, so it assumes no gain from training yet',
  },
  'long-session-short': {
    params: ['sport', 'longestMinutes', 'neededMinutes'],
    says: 'The longest session in the Sport in recent weeks was `longestMinutes`, short of the `neededMinutes` the distance needs',
  },
  'plan-followed-loosely': {
    params: ['done', 'due'],
    says: 'The Athlete did only `done` of `due` planned Workouts in recent weeks, so the range is wider',
  },
  'course-unknown': {
    params: [],
    says: 'TrainWise does not know the course, so climbs could make a ride slower',
  },
  'course-type-only': {
    params: ['courseType'],
    says: 'The course is given only as a type, `courseType`, a band of climbing, so the range is wider than with its exact climbing',
  },
  'weight-unknown': {
    params: [],
    says: 'The Provider does not hold the Athlete’s weight, so a typical rider’s stands in on the ride’s climbs',
  },
  'gives-way': {
    params: ['goalEvent', 'taperWeeks', 'wanted', 'slowerBy'],
    says: 'Another Goal Event, `goalEvent`, is close enough that this one’s taper lasts `taperWeeks` of the `wanted` Weeks, 0 when it is raced inside the other’s recovery or taper, so its likely result on the day is slower by the share `slowerBy`, the part of a taper’s gain it loses',
  },
  'show-effort': {
    params: ['sport'],
    says: 'Would help: for a run, racing a short race or a sustained hard run; for a ride, a sustained hard ride with power',
  },
  'ride-with-power': {
    params: ['sport'],
    says: 'Would help: riding with power, from a power meter or a smart trainer',
  },
  'set-threshold': {
    params: ['sport'],
    says: 'Would help: setting a Threshold in the Sport',
  },
  'refresh-threshold': {
    params: ['sport'],
    says: 'Would help: a ride test or a run time trial to refresh the Threshold; the forecast tool names the Threshold Test waiting for it, in waiting_proposals, as `proposal`',
  },
  'build-long-session': {
    params: ['sport', 'neededMinutes'],
    says: 'Would help: building the longest session in the Sport towards `neededMinutes`',
  },
  'follow-plan': {
    params: [],
    says: 'Would help: following the plan more closely, which is what moves the range on the day',
  },
  'add-course': {
    params: [],
    says: 'Would help: adding the ride’s course to the Goal Event, its type or its exact total climbing',
  },
  'add-climbing': {
    params: [],
    says: 'Would help: adding the exact total climbing to the Goal Event, rather than only its course type',
  },
  'set-weight': {
    params: [],
    says: 'Would help: adding the Athlete’s weight at the Provider',
  },
} as const satisfies Record<ForecastCode, ReasonMeaning>

/** What each rule a Workout Option breaks means, on the day it gives. */
export const BREAK_REASONS = {
  'load-limit': {
    params: [],
    says: 'The Week starting that day would build load faster than its load limit allows, a little above the busiest of the Weeks just before it: TrainWise’s own cautious choice, not a proven line between safe and unsafe',
  },
  'run-length': {
    params: [],
    says: 'The run on that day would be more than 10% longer than the longest run of the 30 days before it',
  },
  hours: {
    params: [],
    says: 'The Week starting that day would run past the Athlete’s hours',
  },
  'hard-days-together': {
    params: [],
    says: 'A hard session the day after another hard session, a long session or a Goal Event, or the day before a Goal Event',
  },
  interruption: {
    params: [],
    says: 'The day falls in time off, in a Restriction that allows no training, or in any time off or Restriction with no end date yet, an easy-only one included',
  },
  restriction: {
    params: [],
    says: 'The day falls in a Restriction, from time off or a Pain Report, that limits what is trained',
  },
  'easy-restart': {
    params: [],
    says: 'The day is one of the easy days after time off or a Pain Report',
  },
  'rest-day': {
    params: [],
    says: 'The day is not one of the Athlete’s training days',
  },
  'too-many-on-day': {
    params: [],
    says: 'The day already holds as many sessions as it takes: one, or two on a double day, but one on any day in time off or a Restriction',
  },
  'no-gym': {
    params: [],
    says: 'A strength session that needs a gym the Athlete does not have',
  },
} as const satisfies Record<ViolationCode, ReasonMeaning>

/** What each reason a what-if cannot be explored means, as explore_scenario answers it. */
export const SCENARIO_REFUSALS = {
  'too-few-hours': {
    params: ['hours'],
    says: 'The change would leave the Athlete only `hours` a Week, fewer than any plan can be made from',
  },
  'sport-not-trained': {
    params: ['sport'],
    says: 'Fewer hours of a Sport the plan does not train',
  },
  'week-not-ahead': {
    params: ['weekOf'],
    says: 'The Week to miss must be a whole Week still to come, from its Monday, and `weekOf` is not',
  },
  'week-outside-plan': {
    params: ['weekOf'],
    says: 'The Week of `weekOf` is not in the Season Plan',
  },
  'week-off-already': {
    params: ['weekOf', 'interruption'],
    says: 'The Week of `weekOf` is already all time off, `interruption`',
  },
  'goal-event-not-found': {
    params: ['goalEvent'],
    says: 'No Goal Event of the Athlete’s has this ID',
  },
  'goal-event-passed': {
    params: ['goalEvent'],
    says: 'The Goal Event has passed',
  },
  'same-priority': {
    params: ['goalEvent', 'priority'],
    says: 'The Goal Event already has this Priority',
  },
  'goal-event-during-interruption': {
    params: ['goalEvent', 'interruption'],
    says: 'The Goal Event falls in time off, `interruption`, which no Priority trains through',
  },
  'no-strength': {
    params: [],
    says: 'The plan holds no strength sessions, so their Strength Focus changes nothing',
  },
  'same-strength-focus': {
    params: ['focus'],
    says: 'Strength sessions are already built for the Strength Focus `focus`',
  },
} as const satisfies Record<ScenarioRefusal['code'], ReasonMeaning>
