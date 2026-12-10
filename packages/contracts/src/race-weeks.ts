import { z } from 'zod'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/** The most Race Weeks an Update carries; the API sends the soonest. */
export const MOST_RACE_WEEKS = 10

/**
 * How to pace a Goal Event for one Target: a run's steady pace with the
 * elapsed time on the way, or a ride's most effort for each stretch of hours,
 * so the first hours are held back. One shape for both, with the other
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
  /** Which of the Athlete's Zones `zone` counts in: `pace` or `heart-rate`; null with no zone. */
  zoneKind: EngineWord.nullable(),
  /** A run's elapsed time every 5 km, or every 10 km or more on a very long run, and at the finish; empty for a ride or without a pace. */
  splits: z
    .array(
      z.object({
        meters: z.int().positive(),
        seconds: z.int().nonnegative(),
      })
    )
    .max(50),
  /** A ride's most effort for each stretch of hours: the held-back first hours one each, then one for the rest; empty for a run. */
  hours: z
    .array(
      z.object({
        /** The stretch's first and last hour, counted from 1. */
        fromHour: z.int().positive(),
        toHour: z.int().positive(),
        /** Watts, or null without a threshold power. */
        power: z.int().positive().nullable(),
        /** Beats per minute, or null without a threshold heart rate. */
        heartRate: z.int().positive().nullable(),
        /** The Athlete's own Zone the cap sits in, counted from 1, or null. */
        zone: z.int().positive().nullable(),
        /** `power` or `heart-rate`, the Zones `zone` counts in; null with no zone. */
        zoneKind: EngineWord.nullable(),
      })
    )
    .max(5),
  /** A ride's stretch Target short enough to fall in a harder band than its minimum Target's, so its caps are higher. */
  beyondMinimumBand: z.boolean(),
})

export type Pacing = z.infer<typeof Pacing>

/**
 * One step of the Fuelling Checklist, by its code, such as
 * `carbohydrate-during`, and its numbers; the phone words it and skips one it
 * has no words for. `practisedOnly` on carbohydrate means up to what the
 * Athlete has practised in training, and `toThirst` on drinking means to
 * thirst, never a volume to force down.
 */
export const FuellingStep = z.object({
  code: EngineWord,
  /** `days-before`, `evening-before`, `morning`, `during` or `after`. */
  when: EngineWord,
  params: z.record(z.string().max(64), z.number()),
})

export type FuellingStep = z.infer<typeof FuellingStep>

/**
 * What an A or B Goal Event's Race Week holds, from 7 days before it to the
 * day itself. It is general endurance guidance, never medical or dietary
 * advice, which the phone says alongside it.
 */
export const RaceWeek = z.object({
  goalEventId: z.uuid(),
  date: z.iso.date(),
  /** Days to go when the Update was made; the phone counts from `date`, since it shows a Race Week again on later days with no signal. */
  daysToGo: z.int().nonnegative(),
  /** How long the Goal Event is likely to take, which sets the fuelling. */
  expectedMinutes: z.int().nonnegative(),
  /** The minimum Target's first, then the stretch Target's when there is one and no pain covers the day. */
  pacing: z.array(Pacing).max(2),
  /** The IDs of the current Season Plan's Workouts from today to the day before, in order, any other Goal Event in those days among them, each with its reasons in the plan. */
  taper: z.array(z.uuid()).max(30),
  fuelling: z.array(FuellingStep).max(20),
  /**
   * Set when a Pain Report's Restriction covers the day: the report, the day
   * it was reported and its Restriction. The phone asks the Athlete whether
   * they still race before it shows any pacing.
   */
  confirm: z
    .object({
      pain: z.uuid(),
      reportedOn: z.iso.date(),
      restriction: EngineWord.nullable(),
    })
    .nullable()
    .optional(),
})

export type RaceWeek = z.infer<typeof RaceWeek>
