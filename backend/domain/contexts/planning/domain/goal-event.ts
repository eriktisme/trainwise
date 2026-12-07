export const PRIORITIES = ['A', 'B', 'C'] as const

export type Priority = (typeof PRIORITIES)[number]

export const GOAL_EVENT_SPORTS = ['running', 'cycling'] as const

export type GoalEventSport = (typeof GOAL_EVENT_SPORTS)[number]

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
  readonly priority: Priority
  readonly minimumTarget: Target
  readonly stretchTarget: TimeTarget | null
}

// Each reason is stable, for code; each message is the one sentence the app shows the Athlete.
const REFUSALS = {
  'goal event in the past': 'That date has already passed.',
  'stretch target not harder':
    'Your stretch target needs to be faster than your minimum target.',
  'goal event not found': 'That goal event could not be found.',
  'goal event removed': 'That goal event has been removed.',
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

/*
 * The earliest calendar date it could be anywhere on Earth when the Athlete
 * made the change, in the time zone furthest behind UTC, twelve hours behind.
 * A phone clock ahead of the API's never counts.
 */
export const earliestToday = (madeAt: Date, now: Date): string =>
  new Date(Math.min(madeAt.getTime(), now.getTime()) - 12 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

/**
 * Why these details cannot be a Goal Event, or null when they can. A date the
 * Goal Event already had is kept even once it has passed, so its other details
 * can still be corrected.
 */
export const refusalFor = (
  event: GoalEvent,
  earliestDate: string,
  before: GoalEvent | null = null
): GoalEventRefusal | null => {
  // ISO calendar dates order as text.
  if (event.date !== before?.date && event.date < earliestDate)
    return 'goal event in the past'
  const { minimumTarget, stretchTarget } = event
  if (
    stretchTarget !== null &&
    minimumTarget.kind === 'time' &&
    stretchTarget.seconds >= minimumTarget.seconds
  )
    return 'stretch target not harder'
  return null
}
