import type { WorkoutReasonCode } from './plan'

/** What a reason on a Workout means, with the params it carries. */
export interface ReasonMeaning {
  readonly params: readonly string[]
  readonly says: string
}

/**
 * What each reason a Workout carries means: what it trains, why it is on
 * its day, why it is as hard and as long as it is, and how it changed. The
 * one place they are written down, for the README and the Coach alike, and
 * every Workout reason must have one.
 */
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
    says: 'An easy or long session’s length, worked out from the Week’s target Training Load, `target`, and `share` is that target against the Athlete’s usual training level. The target is the kind of Week’s load scaled to the days left to train in it, then held under the load limit less what was already done that Week, so 0.8 is 80% of usual, or 20% below it, and 1.07 is 7% above it; a share below 1 can mean a lighter Week, fewer days to train, or a Week held under the load limit',
  },
  'long-capped': {
    params: ['most', 'goalEvent'],
    says: 'A long session held at its most minutes: those the Goal Event it builds towards needs, `goalEvent`, or else the most for any long session',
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
} as const satisfies Record<WorkoutReasonCode, ReasonMeaning>
