import { z } from 'zod'

import { Restriction } from './interruptions'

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

/** What one Pain Report limits on its own: the Restriction, for how many days, its own day included, and whether to see a professional. */
export interface PainEasing {
  readonly restriction: Restriction
  readonly days: number
  readonly seeAProfessional: boolean
}

/** Where running loads what hurts, so moderate pain there rules running out. */
const RUNNING_LOADS: ReadonlySet<PainArea> = new Set([
  'foot-ankle',
  'shin-calf',
  'knee',
  'thigh',
  'hip',
])

/**
 * The Training Engine's rule for one Pain Report, copied so the phone can say
 * what to do with no signal; the engine's spec fails if the two ever differ.
 * Pain reported again for a week also stops training, which only the
 * engine sees, so the Proposal says it.
 */
export const painEasingOf = ({
  area,
  severity,
  changesMovement,
}: Pick<ReportPain, 'area' | 'severity' | 'changesMovement'>): PainEasing => {
  if (severity === 'severe' || changesMovement || area === 'chest')
    return { restriction: 'no-training', days: 7, seeAProfessional: true }
  const days = severity === 'moderate' ? 5 : 3
  if (severity === 'moderate' && RUNNING_LOADS.has(area))
    return { restriction: 'no-running', days, seeAProfessional: false }
  return { restriction: 'easy-only', days, seeAProfessional: false }
}
