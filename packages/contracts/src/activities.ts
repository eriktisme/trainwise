import { z } from 'zod'

import { ActivityMatch } from './matches'
import { ActivityQuestion } from './questions'

/** The kinds of training TrainWise knows, as `GLOSSARY.md` names them. */
export const Sport = z.enum(['running', 'cycling', 'strength', 'mobility'])

export type Sport = z.infer<typeof Sport>

/** The pace held at one heart rate in an Activity, worked out from its recorded streams. */
export const HeartRatePace = z.object({
  /** The middle of a band 5 beats per minute wide, such as 150 for 148 to 152. */
  bpm: z.int().positive(),
  /** How long the heart rate stayed in that band, moving, after the first 10 minutes. */
  seconds: z.int().positive(),
  /** The average speed over that time, in metres per second. */
  metersPerSecond: z.number().positive(),
})

export type HeartRatePace = z.infer<typeof HeartRatePace>

/** Whether time in a Zone, or a planned step, counts as easy, steady or hard. */
export const ZoneKind = z.enum(['easy', 'steady', 'hard'])

export type ZoneKind = z.infer<typeof ZoneKind>

/**
 * How each of the Season Plan's intensities counts, which the API also
 * counts an Activity's Zones by: a Zone is the kind of the intensities whose
 * share of the Threshold its middle falls among.
 */
export const ZONE_KIND_OF_INTENSITY = {
  recovery: 'easy',
  endurance: 'easy',
  tempo: 'steady',
  'sweet-spot': 'steady',
  threshold: 'hard',
  vo2max: 'hard',
} as const satisfies Readonly<Record<string, ZoneKind>>

/** The time an Activity spent in one of the Athlete's Zones, and how that Zone counts. */
export const ZoneTime = z.object({
  seconds: z.int().nonnegative(),
  kind: ZoneKind,
})

export type ZoneTime = z.infer<typeof ZoneTime>
/** The fastest an Activity covered one distance, anywhere inside it. */
export const BestEffort = z.object({
  /** The distance, in metres, such as 5000 or 21097.5. */
  meters: z.number().positive(),
  /** How long the fastest stretch of that distance took. */
  seconds: z.number().positive(),
})

export type BestEffort = z.infer<typeof BestEffort>

/** The most power an Activity held for one duration. */
export const PowerCurvePoint = z.object({
  /** The duration, such as 5, 60, 300, 1200 or 3600. */
  seconds: z.int().positive(),
  /** The highest average power held for that long, in watts. */
  watts: z.number().positive(),
})

export type PowerCurvePoint = z.infer<typeof PowerCurvePoint>

/** One set of an Exercise as the Athlete did it; a measure the Provider did not record is null. */
export const ActivitySet = z.object({
  /** A warm-up, a working set, one taken to failure, or a drop set. */
  kind: z.enum(['warm-up', 'working', 'failure', 'drop']),
  reps: z.int().nonnegative().nullable(),
  /** The weight lifted, in kilograms; null for one without weight, such as a plank. */
  kilograms: z.number().nonnegative().nullable(),
  /** How long it was held, for a timed set. */
  seconds: z.number().nonnegative().nullable(),
  /** How far it went, for a set measured in distance. */
  meters: z.number().nonnegative().nullable(),
})

export type ActivitySet = z.infer<typeof ActivitySet>

/** One Exercise of a strength Activity, as the Athlete did it. */
export const ActivityExercise = z.object({
  /** Its title at the Provider, such as "Squat (Barbell)". */
  name: z.string(),
  /** The Hevy exercise template it was, as a planned Exercise's `hevyTemplateId` names it; null when the Provider did not say. */
  hevyTemplateId: z.string().nullable(),
  sets: z.array(ActivitySet).max(100),
})

export type ActivityExercise = z.infer<typeof ActivityExercise>

/** How hard the Athlete says an Activity felt, from 1, very easy, to 10, the hardest they could. */
export const Effort = z.int().min(1).max(10)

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
  /** How far it climbed, in metres, null when the device recorded no climb, and absent from an older API. */
  elevationGainMeters: z.number().nonnegative().nullable().optional(),
  /**
   * The Provider it came from, such as `intervals.icu`, null for one no Provider
   * sent, such as a Synthetic Athlete's, and absent from an older API. Any
   * word, since a newer API may know another Provider.
   */
  provider: z.string().nullable().optional(),
  /** The device that recorded it, as the Provider names it, such as "Garmin Forerunner 965", or null when it did not say. */
  deviceName: z.string().nullable().optional(),
  /** The highest average power it held for 20 minutes, in watts; null for one without power, shorter, or not worked out yet. */
  best20MinutePower: z.number().positive().nullable().optional(),
  /** The pace it held at each heart rate, a run's only; null for one without heart rate, or not worked out yet. */
  paceByHeartRate: z.array(HeartRatePace).nullable().optional(),
  /**
   * A run's or ride's time in each Zone, lowest first, by heart rate, else
   * pace or power; empty when the device recorded none of them, null until
   * TrainWise has asked, and absent from an older API.
   */
  timeInZones: z.array(ZoneTime).max(20).nullable().optional(),
  /** A run's fastest 400 m, 1 km, 5 km, 10 km, half and marathon it covered, shortest first; empty for a run that covered none, and null for any other Sport or a run not worked out yet. */
  bestEfforts: z.array(BestEffort).nullable().optional(),
  /** A ride's most power for 5 seconds, 1, 5 and 20 minutes and an hour it lasted, shortest first; empty for a ride without power, and null for any other Sport or a ride not worked out yet. */
  powerCurve: z.array(PowerCurvePoint).nullable().optional(),
  /** A strength session's Exercises in the order they were done, each with its sets; null when its Provider sent none, as Intervals.icu never does, and absent from an older API. */
  exercises: z.array(ActivityExercise).max(50).nullable().optional(),
  /** How hard the Athlete said it felt, kept as their own view apart from what was measured; null until they say. */
  effort: Effort.nullable().optional(),
  /** The Athlete hid its Best Efforts from their bests, such as for a GPS glitch; absent from an older API, meaning not hidden. */
  bestsHidden: z.boolean().optional(),
  /** The distances in metres of a run's, or durations in seconds of a ride's, Best Efforts the Athlete hid one by one; absent from an older API, meaning none. */
  hiddenEfforts: z.array(z.number().positive()).max(20).optional(),
  /**
   * What it was matched to, or its Athlete's answer; null on a day no
   * approved Season Plan covers, or before matching ran, and absent from an older API.
   */
  match: ActivityMatch.nullable().optional(),
  /**
   * The one question asked about how it departed from its Workout, with the
   * Athlete's answer; null when none was asked, as for most, and absent from
   * an older API.
   */
  question: ActivityQuestion.nullable().optional(),
})

export type Activity = z.infer<typeof Activity>

/** The payload of `rateEffort`: how hard an Activity felt, or null to take the answer back. */
export const RateEffort = z.object({
  activityId: z.uuid(),
  effort: Effort.nullable(),
})

export type RateEffort = z.infer<typeof RateEffort>

/** The payload of `hideBests`: whether an Activity's Best Efforts are left out of the Athlete's bests, or brought back; all of them, or with `measure` only the one over that distance in metres or duration in seconds. */
export const HideBests = z.object({
  activityId: z.uuid(),
  hidden: z.boolean(),
  measure: z.number().positive().max(100_000).optional(),
})

export type HideBests = z.infer<typeof HideBests>

/** Why the API refused a `rateEffort` or `hideBests` Command. */
export const EffortRefusal = z.enum(['activity not found'])
