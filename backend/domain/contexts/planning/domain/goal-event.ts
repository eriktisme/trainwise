import { v5 as uuidv5 } from 'uuid'

import type { RaceDone } from '@/domain/engine'
import {
  dayIn,
  FURTHEST_EAST,
  FURTHEST_WEST,
} from '@/domain/platform/time-zone'

export const PRIORITIES = ['A', 'B', 'C'] as const

export type Priority = (typeof PRIORITIES)[number]

/** The endurance Sports only: strength and mobility have no Goal Events to train towards. */
export const GOAL_EVENT_SPORTS = ['running', 'cycling'] as const

export type GoalEventSport = (typeof GOAL_EVENT_SPORTS)[number]

export const COURSE_TYPES = ['flat', 'rolling', 'hilly', 'mountainous'] as const

export type CourseType = (typeof COURSE_TYPES)[number]

export interface TimeTarget {
  readonly kind: 'time'
  readonly seconds: number
}

export type Target = { readonly kind: 'finish' } | TimeTarget

export interface GoalEvent {
  readonly id: string
  readonly name: string
  /** A calendar date where it is held, as YYYY-MM-DD. */
  readonly date: string
  readonly sport: GoalEventSport
  readonly distanceMeters: number
  /** The course's total climbing in metres, which outweighs its type; null while not given. */
  readonly climbingMeters: number | null
  /** How hilly the course is, as the Athlete gave it; null while not given. */
  readonly courseType: CourseType | null
  readonly priority: Priority
  readonly minimumTarget: Target
  readonly stretchTarget: TimeTarget | null
}

/** A Goal Event as a Command gives it: a phone older than the course leaves it out. */
export type GoalEventDetails = Omit<
  GoalEvent,
  'climbingMeters' | 'courseType'
> & {
  readonly climbingMeters?: number | null
  readonly courseType?: CourseType | null
}

/**
 * The Goal Event these details make: a course left out keeps what `before`
 * held, so an older phone's change never forgets one.
 */
export const goalEventOf = (
  details: GoalEventDetails,
  before: GoalEvent | null = null
): GoalEvent => ({
  ...details,
  climbingMeters:
    details.climbingMeters === undefined
      ? (before?.climbingMeters ?? null)
      : details.climbingMeters,
  courseType:
    details.courseType === undefined
      ? (before?.courseType ?? null)
      : details.courseType,
})

/** The most Goal Events an Athlete may have at once, which keeps every Update small enough to carry them all; no real season has that many. */
export const MOST_GOAL_EVENTS = 100

// Each reason is stable, for code; each message is the one sentence the app shows the Athlete.
const REFUSALS = {
  'goal event in the past': 'That date has already passed.',
  'goal event too far ahead': 'Pick a date within two years.',
  'stretch target not harder':
    'Your stretch target needs to be faster than your minimum target.',
  'goal event not found': 'That goal event could not be found.',
  'too many goal events': `You can have up to ${MOST_GOAL_EVENTS} goal events. Remove one you no longer need first.`,
} as const

export type GoalEventRefusal = keyof typeof REFUSALS

// The same shape as the sync context's CommandOutcome, so a use case answers a Command as it is.
export type Answer =
  | { readonly status: 'accepted' }
  | {
      readonly status: 'refused'
      readonly reason: GoalEventRefusal
      readonly message: string
    }

export const ACCEPTED: Answer = { status: 'accepted' }

export const refused = (reason: GoalEventRefusal): Answer => ({
  status: 'refused',
  reason,
  message: REFUSALS[reason],
})

const HOUR = 60 * 60 * 1000

/** The longest a phone may hold a change offline before its own clock stops counting. */
export const LONGEST_OFFLINE_DAYS = 90

/**
 * How many years ahead a Goal Event may be: the furthest season anyone plans
 * for. The engine plans every Week up to it, so on 2026-12-08 a race in 2099
 * made each Version about 428 KB and took seconds to draft, far more than an
 * Update can carry. To repeat it, raise this locally and draft such a race.
 */
export const FURTHEST_YEARS = 2

/*
 * When the Athlete made the change, as far as the API trusts it: a phone
 * clock ahead of the API's never counts, and one set further back than the
 * longest offline time counts only that far.
 */
const madeWhen = (madeAt: Date, now: Date): number =>
  Math.max(
    Math.min(madeAt.getTime(), now.getTime()),
    now.getTime() - LONGEST_OFFLINE_DAYS * 24 * HOUR
  )

/** The earliest calendar date it could be anywhere on Earth when the change was made, twelve hours behind UTC. No training leads to one before it, which is most likely a slip of the year. */
const earliestToday = (madeAt: Date, now: Date): string =>
  dayIn(new Date(madeWhen(madeAt, now)), FURTHEST_WEST)

// Adds to the year as text, which ISO dates order by, so 29 February needs no twin.
const yearsAfter = (day: string, years: number): string =>
  `${Number(day.slice(0, 4)) + years}${day.slice(4)}`

/**
 * The latest date a Goal Event may have: two years after the latest calendar
 * date anywhere on Earth when the change was made, fourteen hours ahead of
 * UTC, so no Athlete's own today counts as later.
 */
export const furthestDate = (madeAt: Date, now: Date): string =>
  yearsAfter(
    dayIn(new Date(madeWhen(madeAt, now)), FURTHEST_EAST),
    FURTHEST_YEARS
  )

/** The dates a change made at `madeAt` may give a Goal Event, inclusive, as YYYY-MM-DD. */
export interface AllowedDates {
  readonly earliest: string
  readonly furthest: string
}

export const allowedDates = (madeAt: Date, now: Date): AllowedDates => ({
  earliest: earliestToday(madeAt, now),
  furthest: furthestDate(madeAt, now),
})

/**
 * Why these details cannot be a Goal Event, or null when they can. A date the
 * Goal Event already had is kept even once it has passed, so its other details
 * can still be corrected; one too far ahead never is.
 */
export const refusalFor = (
  event: GoalEvent,
  { earliest, furthest }: AllowedDates,
  before: GoalEvent | null = null
): GoalEventRefusal | null => {
  // ISO calendar dates order as text.
  if (event.date !== before?.date && event.date < earliest)
    return 'goal event in the past'
  if (event.date > furthest) return 'goal event too far ahead'
  const { minimumTarget, stretchTarget } = event
  if (
    stretchTarget !== null &&
    minimumTarget.kind === 'time' &&
    stretchTarget.seconds >= minimumTarget.seconds
  )
    return 'stretch target not harder'
  return null
}

/** A Goal Event an Activity carried out, with its Priority. */
export interface RaceOfGoalEvent extends RaceDone {
  readonly priority: Priority
}

// Fixed, so a race always names the same recovery Proposal.
const RECOVERY_NAMESPACE = '6f1c2b9e-3d4a-4e7f-9b8c-1a2d3e4f5a6b'

/** The ID of the Proposal recovering from a Goal Event's race, or of the one offering it again after the Proposal `after`. */
export const recoveryProposalIdOf = (
  goalEventId: string,
  after?: string
): string =>
  uuidv5(
    after === undefined ? goalEventId : `${goalEventId}:${after}`,
    RECOVERY_NAMESPACE
  )
