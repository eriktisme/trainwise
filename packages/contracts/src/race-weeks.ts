import { z } from 'zod'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/**
 * How to pace a Goal Event for one Target: a run's steady pace with the
 * elapsed time every 5 km and at the finish, or a ride's most effort in each
 * hour, so the first hours are held back. One shape for both, with the other
 * Sport's part empty, so a Sport an older phone does not know never stops
 * its Update.
 */
export const Pacing = z.object({
  /** `running` or `cycling`; the phone skips one it does not know. */
  sport: EngineWord,
  /** `minimum` or `stretch`, the Target it is for. */
  target: EngineWord,
  /** `target-time` for a time Target, or `finishing` when built for finishing. */
  by: EngineWord,
  /** The time Target, or an estimate when built for finishing; null when a run has no threshold pace to estimate from. */
  finishSeconds: z.int().positive().nullable(),
  /** A run's steady pace, or null for a ride or a run paced by heart rate alone. */
  secondsPerKm: z.int().positive().nullable(),
  /** The heart rate a run built for finishing stays in, in beats per minute; null otherwise. */
  heartRate: z
    .object({ low: z.int().positive(), high: z.int().positive() })
    .nullable(),
  /** The Athlete's own Zone a run's pace or heart rate sits in, counted from 1, or null. */
  zone: z.int().positive().nullable(),
  /** A run's elapsed time at each 5 km and the finish; empty for a ride or without a pace. */
  splits: z
    .array(
      z.object({
        meters: z.int().positive(),
        seconds: z.int().nonnegative(),
      })
    )
    .max(100),
  /** A ride's most effort in each hour, the first hour first; empty for a run. */
  hours: z
    .array(
      z.object({
        /** Watts, or null without a threshold power. */
        power: z.int().positive().nullable(),
        /** Beats per minute, or null without a threshold heart rate. */
        heartRate: z.int().positive().nullable(),
        /** The Athlete's own Zone the cap sits in, counted from 1, or null. */
        zone: z.int().positive().nullable(),
      })
    )
    .max(48),
})

export type Pacing = z.infer<typeof Pacing>

/** One step of the Fuelling Checklist, by its code, such as `carbohydrate-during`, and its numbers; the phone words it and skips one it has no words for. */
export const FuellingStep = z.object({
  code: EngineWord,
  /** `days-before`, `evening-before`, `morning`, `during` or `after`. */
  when: EngineWord,
  params: z.record(z.string().max(64), z.number()),
})

export type FuellingStep = z.infer<typeof FuellingStep>

/** What an A or B Goal Event's Race Week holds, from 7 days before it to the day itself. */
export const RaceWeek = z.object({
  goalEventId: z.uuid(),
  date: z.iso.date(),
  daysToGo: z.int().nonnegative(),
  /** How long the Goal Event is likely to take, which sets the fuelling. */
  expectedMinutes: z.int().nonnegative(),
  /** The minimum Target's first, then the stretch Target's when there is one. */
  pacing: z.array(Pacing).max(2),
  /** The IDs of the current Season Plan's Workouts from today to the day before, in order, each with its reasons in the plan. */
  taper: z.array(z.uuid()).max(30),
  fuelling: z.array(FuellingStep).max(20),
})

export type RaceWeek = z.infer<typeof RaceWeek>
