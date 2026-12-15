import { z } from 'zod'

/** How much a Goal Event may shape training when it competes with another, A winning. */
export const Priority = z.enum(['A', 'B', 'C'])

export type Priority = z.infer<typeof Priority>

/** The Sports a Goal Event can be in: the endurance ones. */
export const GoalEventSport = z.enum(['running', 'cycling'])

export type GoalEventSport = z.infer<typeof GoalEventSport>

/** How hilly a Goal Event's course is, the quick answer to its total climbing. */
export const CourseType = z.enum(['flat', 'rolling', 'hilly', 'mountainous'])

export type CourseType = z.infer<typeof CourseType>

// Bounds no real Goal Event reaches, so whatever passes them the database can store.
const LONGEST_SECONDS = 14 * 24 * 60 * 60
const LONGEST_METERS = 2_000_000
const MOST_CLIMBING_METERS = 100_000
const EARLIEST_DATE = '2000-01-01'
const LATEST_DATE = '2999-12-31'

/** A Target of finishing within a time, in whole seconds, at most 14 days. */
export const TimeTarget = z.object({
  kind: z.literal('time'),
  seconds: z.int().positive().max(LONGEST_SECONDS),
})

export type TimeTarget = z.infer<typeof TimeTarget>

/** The result the Athlete aims for at a Goal Event: simply finishing, or finishing within a time. */
export const Target = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('finish') }),
  TimeTarget,
])

export type Target = z.infer<typeof Target>

/** What the Athlete says about a Goal Event, the same when they add it as when they change it. */
const GoalEventDetails = {
  /** A UUIDv7, made on the phone when the Athlete added it. */
  id: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^\P{Cc}*$/u, 'A name has no control characters.'),
  /** The day it is held, as an ISO 8601 calendar date where it is held, such as 2027-04-11, in 2000 to 2999. */
  date: z.iso
    .date()
    .refine((date) => date >= EARLIEST_DATE && date <= LATEST_DATE),
  sport: GoalEventSport,
  /** At most 2,000 km. */
  distanceMeters: z.int().positive().max(LONGEST_METERS),
  /**
   * The course's total climbing in whole metres, at most 100 km, which
   * outweighs its type; null while not given. Left out by a phone from before
   * it was kept, which keeps what TrainWise holds.
   */
  climbingMeters: z.int().nonnegative().max(MOST_CLIMBING_METERS).nullish(),
  /** How hilly the course is, when the Athlete gave its type; null while not given, and left out as the climbing is. */
  courseType: CourseType.nullish(),
  priority: Priority,
  minimumTarget: Target,
  /** Harder than the minimum Target, so always a time, or null for none. */
  stretchTarget: TimeTarget.nullable(),
}

/** A Goal Event as the phone keeps it, which an Update brings. */
export const GoalEvent = z.object(GoalEventDetails)

export type GoalEvent = z.infer<typeof GoalEvent>

/** The payload of the command that adds a Goal Event. */
export const AddGoalEvent = z.object(GoalEventDetails)

export type AddGoalEvent = z.infer<typeof AddGoalEvent>

/** The payload of the command that changes a Goal Event: every detail, as it should be from now on. */
export const ChangeGoalEvent = z.object(GoalEventDetails)

export type ChangeGoalEvent = z.infer<typeof ChangeGoalEvent>

/** The payload of the command that removes a Goal Event. */
export const RemoveGoalEvent = z.object({ id: z.uuid() })

export type RemoveGoalEvent = z.infer<typeof RemoveGoalEvent>
