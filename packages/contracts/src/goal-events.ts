import { z } from 'zod'

/** How much a Goal Event may shape training when it competes with another, A winning. */
export const Priority = z.enum(['A', 'B', 'C'])

export type Priority = z.infer<typeof Priority>

/** The Sports a Goal Event can be in: the endurance ones. */
export const GoalEventSport = z.enum(['running', 'cycling'])

export type GoalEventSport = z.infer<typeof GoalEventSport>

/** A Target of finishing within a time, in whole seconds. */
export const TimeTarget = z.object({
  kind: z.literal('time'),
  seconds: z.int().positive(),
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
  name: z.string().trim().min(1).max(120),
  /** The day it is held, as an ISO 8601 calendar date where it is held, such as 2027-04-11. */
  date: z.iso.date(),
  sport: GoalEventSport,
  distanceMeters: z.int().positive(),
  priority: Priority,
  minimumTarget: Target,
  /** Harder than the minimum Target, so always a time, or null for none. */
  stretchTarget: TimeTarget.nullable(),
}

/** The payload of the command that adds a Goal Event. */
export const AddGoalEvent = z.object(GoalEventDetails)

export type AddGoalEvent = z.infer<typeof AddGoalEvent>

/** The payload of the command that changes a Goal Event: every detail, as it should be from now on. */
export const ChangeGoalEvent = z.object(GoalEventDetails)

export type ChangeGoalEvent = z.infer<typeof ChangeGoalEvent>

/** The payload of the command that removes a Goal Event. */
export const RemoveGoalEvent = z.object({ id: z.uuid() })

export type RemoveGoalEvent = z.infer<typeof RemoveGoalEvent>
