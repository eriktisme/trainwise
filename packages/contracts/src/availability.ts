import { z } from 'zod'

export const Weekday = z.enum([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
])

export type Weekday = z.infer<typeof Weekday>

export const TimeOfDay = z.enum(['morning', 'midday', 'evening'])

export type TimeOfDay = z.infer<typeof TimeOfDay>

/** A day the Athlete prefers to train, and the times of day that suit them on it. */
export const PreferredDay = z.object({
  day: Weekday,
  times: z.array(TimeOfDay).max(3),
})

export type PreferredDay = z.infer<typeof PreferredDay>

/** When and how much the Athlete can usually train, as `GLOSSARY.md` defines Availability. */
export const Availability = z.object({
  /** In half-hour steps, from 0.5 to 40. */
  hoursPerWeek: z.number(),
  preferredDays: z.array(PreferredDay).max(7),
  /** Preferred days with room for two sessions. */
  doubleDays: z.array(Weekday).max(7),
  gymAccess: z.boolean(),
})

export type Availability = z.infer<typeof Availability>

/** The payload of the command that replaces the Athlete's Availability as a whole. */
export const SetAvailability = Availability

export type SetAvailability = z.infer<typeof SetAvailability>

/** Why the API refused to set an Availability. */
export const AvailabilityRefusal = z.enum([
  'hours out of range',
  'no preferred day',
  'listed twice',
  'day without time',
  'double day not preferred',
])

export type AvailabilityRefusal = z.infer<typeof AvailabilityRefusal>
