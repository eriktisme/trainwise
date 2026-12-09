import { z } from 'zod'

/** Where it hurts, from a closed list: TrainWise asks where, never what it is. */
export const PainArea = z.enum([
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
  'back',
  'upper-body',
  'chest',
])

export type PainArea = z.infer<typeof PainArea>

export const PainSeverity = z.enum(['mild', 'moderate', 'severe'])

export type PainSeverity = z.infer<typeof PainSeverity>

/**
 * The payload of `reportPain`: what the Athlete says hurts, in closed
 * choices and no words of their own, since it is health data. The API takes
 * the day from when the Command was made, in the Athlete's time zone.
 */
export const ReportPain = z.object({
  /** A UUIDv7, made on the phone. */
  id: z.uuid(),
  area: PainArea,
  severity: PainSeverity,
  /** Whether it changes how they move, such as a limp. */
  changesMovement: z.boolean(),
})

export type ReportPain = z.infer<typeof ReportPain>
