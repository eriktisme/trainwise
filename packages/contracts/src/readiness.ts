import { z } from 'zod'

// A word the Training Engine uses, open, so an engine with a new one never stops an older phone's Update.
const EngineWord = z.string().min(1).max(64)

/**
 * One part of Readiness, such as last night's sleep, set against the
 * Athlete's Usual Range for it, with where it came from and how far it can
 * be trusted. The phone skips a part it does not know.
 */
export const ReadinessPart = z.object({
  /** `sleep`, `resting-heart-rate`, `hrv`, `form`, or a Check-in's question, such as `energy`. */
  part: EngineWord,
  /** The measure, such as `hrv rmssd`, or null for Form and a part with no value. */
  measure: EngineWord.nullable(),
  /** The Provider it came from, or null for Form, which TrainWise works out from the Activities. */
  provider: z.string().max(64).nullable(),
  /** Seconds of sleep, beats per minute, milliseconds of HRV, or Form; null when missing. */
  value: z.number().nullable(),
  /** The day the value is from, which is an earlier day when `quality` is `earlier`. */
  on: z.iso.date().nullable(),
  /** The middle 80% of the values of the 42 days before, or null with too few of them. */
  usualRange: z.object({ low: z.number(), high: z.number() }).nullable(),
  /** `within`, `above` or `below` the Usual Range; null without both. */
  position: EngineWord.nullable(),
  /** `today`, `earlier`, `missing` or `short-history`. */
  quality: EngineWord,
  /** How many more days of values a Usual Range needs; 0 once there is one. */
  moreDays: z.int().nonnegative(),
  /** The Athlete's own answer, such as `worse`, for a Check-in's part only. */
  answer: EngineWord.optional(),
  /**
   * Another Provider's value of the same measure and day, when the two truly
   * disagree, such as nights more than an hour apart; absent otherwise and
   * from an older API. The part still reads its own `provider`'s value.
   */
  disagreement: z
    .object({ provider: z.string().max(64), value: z.number() })
    .optional(),
})

export type ReadinessPart = z.infer<typeof ReadinessPart>

/**
 * How ready the Athlete is to train today, as the Training Engine judged it:
 * one of three words, never a score, with the reasons and every part.
 */
export const Readiness = z.object({
  /** The Athlete's day it is for; the phone shows one from an earlier day as that day's. */
  day: z.iso.date(),
  /** When it was worked out. */
  workedOutAt: z.iso.datetime(),
  /** `ready`, `go-easier` or `easy-only`, or null when there is too little to judge. */
  judgement: EngineWord.nullable(),
  /**
   * Each a code with its numbers, such as `off` with its `part`, `held-off`,
   * `rest-if-unwell` or `too-little-to-judge`, which the phone words.
   */
  reasons: z
    .array(
      z.object({
        code: EngineWord,
        params: z.record(z.string().max(64), z.union([z.string(), z.number()])),
      })
    )
    .max(100),
  // Generous, so a part a later engine adds, such as a Check-in's answers, never stops an older phone.
  parts: z.array(ReadinessPart).max(50),
})

export type Readiness = z.infer<typeof Readiness>

/** One day of the Athlete's Wellness, each value with its Provider, as the Readiness screen shows the last week. */
export const WellnessDay = z.object({
  day: z.iso.date(),
  values: z
    .array(
      z.object({
        /** Such as `sleep duration` or `hrv rmssd`; the phone skips one it does not know. */
        measure: EngineWord,
        value: z.number(),
        /** False for a value no body produces, which the phone shows as such and never draws. */
        plausible: z.boolean(),
        provider: z.string().max(64),
      })
    )
    .max(100),
})

export type WellnessDay = z.infer<typeof WellnessDay>

/** A store on the phone the app reads Wellness from and sends, as `recordWellness`. */
export const PhoneProvider = z.enum(['apple health'])

export type PhoneProvider = z.infer<typeof PhoneProvider>

/** The measures the phone sends; Apple Health's HRV is SDNN, never RMSSD. */
export const PhoneMeasure = z.enum([
  'sleep duration',
  'resting heart rate',
  'hrv sdnn',
])

export type PhoneMeasure = z.infer<typeof PhoneMeasure>

/** The most daily summaries one `recordWellness` may carry: three measures of the Usual Range's 42 days and today, with room. */
export const WELLNESS_BATCH_LIMIT = 150

/**
 * The payload of `recordWellness`: daily summaries the phone worked out
 * from `provider`, each one day's value of one measure, never raw samples.
 * Seconds of sleep, filed under the Athlete's local day they woke on,
 * beats per minute, or milliseconds of HRV. A day and measure sent again
 * replace the value kept from the phone, never Intervals.icu's. At most
 * `WELLNESS_BATCH_LIMIT`, so the phone sends a long history in several.
 */
export const RecordWellness = z
  .object({
    provider: PhoneProvider,
    values: z
      .array(
        z.object({
          day: z.iso.date(),
          measure: PhoneMeasure,
          value: z.number(),
        })
      )
      .min(1)
      .max(WELLNESS_BATCH_LIMIT),
  })
  .refine(
    ({ values }) =>
      new Set(values.map(({ day, measure }) => `${day} ${measure}`)).size ===
      values.length,
    { message: 'Each day sends each measure once.' }
  )

export type RecordWellness = z.infer<typeof RecordWellness>

/**
 * Why `recordWellness` was refused: a day after the Athlete's today. A batch
 * over the limit is refused as `invalid payload`, and a value no body
 * produces is kept and marked, never refused.
 */
export const WellnessRefusal = z.enum(['wellness in the future'])

export type WellnessRefusal = z.infer<typeof WellnessRefusal>
