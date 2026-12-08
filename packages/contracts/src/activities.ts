import { z } from 'zod'

import { ActivityMatch } from './matches'

/** The kinds of training TrainWise knows, as `GLOSSARY.md` names them. */
export const Sport = z.enum(['running', 'cycling', 'strength', 'mobility'])

export type Sport = z.infer<typeof Sport>

/** A session the Athlete actually did, as the phone keeps it. */
export const Activity = z.object({
  /** A UUIDv7, made by the API when the Activity was first imported. */
  id: z.uuid(),
  sport: Sport,
  /** The name the Provider gave it, such as "Morning run". */
  name: z.string(),
  /** When it started, as an ISO 8601 time in UTC. */
  startedAt: z.iso.datetime(),
  /** How long it lasted, in whole seconds. */
  durationSeconds: z.int().nonnegative(),
  /** How far it went, in metres, or null for a session with no distance, such as strength. */
  distanceMeters: z.number().nonnegative().nullable(),
  /**
   * How much it stressed the Athlete, on the scale Intervals.icu uses.
   * Null or absent when unknown, as from an API that predates it.
   */
  trainingLoad: z.number().nonnegative().nullable().optional(),
  /** Its average heart rate in beats per minute, null when the device recorded none, and absent from an older API. */
  averageHeartRate: z.number().positive().nullable().optional(),
  /** Its average power in watts, null when the device recorded none, and absent from an older API. */
  averagePower: z.number().positive().nullable().optional(),
  /**
   * What it was matched to, or its Athlete's answer; null on a day no
   * approved Season Plan covers, or before matching ran, and absent from an older API.
   */
  match: ActivityMatch.nullable().optional(),
})

export type Activity = z.infer<typeof Activity>
