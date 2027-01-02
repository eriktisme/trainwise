import { z } from 'zod'

/** The Sports whose Thresholds and Zones the Athlete Profile holds. */
export const ThresholdSport = z.enum(['running', 'cycling'])

export type ThresholdSport = z.infer<typeof ThresholdSport>

/**
 * One Zone, by the top of its band in its kind's unit: percent of the
 * threshold pace or power, or beats per minute. The top Zone may have no
 * ceiling, which is null.
 */
export const Zone = z.object({
  name: z.string().nullable(),
  upTo: z.number().positive().nullable(),
})

export type Zone = z.infer<typeof Zone>

/** A Sport's Thresholds and Zones, exactly as Intervals.icu holds them; a value it has none for is null. */
export const SportThresholds = z.object({
  sport: ThresholdSport,
  /** In metres per second, as Intervals.icu keeps it. */
  thresholdPace: z.number().positive().nullable(),
  /** In watts. */
  thresholdPower: z.int().positive().nullable(),
  thresholdHeartRate: z.int().positive().nullable(),
  maxHeartRate: z.int().positive().nullable(),
  /** Ceilings in percent of the threshold pace, slowest first. */
  paceZones: z.array(Zone),
  /** Ceilings in percent of the threshold power, easiest first. */
  powerZones: z.array(Zone),
  /** Ceilings in beats per minute, lowest first. */
  heartRateZones: z.array(Zone),
  /** When they last changed at Intervals.icu, as an ISO 8601 time in UTC, if it says. */
  setAt: z.iso.datetime().nullable(),
})

export type SportThresholds = z.infer<typeof SportThresholds>

/** The Athlete's Thresholds and Zones, whole, and when TrainWise last copied them from Intervals.icu. */
export const Thresholds = z.object({
  restingHeartRate: z.int().positive().nullable(),
  sports: z.array(SportThresholds),
  mirroredAt: z.iso.datetime(),
})

export type Thresholds = z.infer<typeof Thresholds>

/** The most changes an Update's Threshold history carries, years of them, since a Threshold moves a few times a season. */
export const MOST_THRESHOLD_CHANGES = 200

/** One Threshold taking a new value, kept so the phone can show how it moved. */
export const ThresholdChange = z.object({
  sport: ThresholdSport,
  /** Which Threshold: `pace` in metres per second, `power` in watts or `heart rate` in beats per minute; any short word, so a new one never stops an older phone's Update. */
  measure: z.string().min(1).max(32),
  value: z.number().positive(),
  /** When it took this value, as an ISO 8601 time in UTC. */
  setAt: z.iso.datetime(),
})

export type ThresholdChange = z.infer<typeof ThresholdChange>

/** What one Activity says the Threshold is, in the Threshold's own unit. */
export const ThresholdEvidence = z.object({
  activityId: z.uuid(),
  estimate: z.number().positive(),
  /** True when the Activity carried out a Threshold Test, which is enough on its own. */
  test: z.boolean().optional(),
})

export type ThresholdEvidence = z.infer<typeof ThresholdEvidence>

/** One Zone's ceiling in the Athlete's own numbers, before and after; null for the top Zone, which has none, and before a first Threshold. */
export const ZoneChange = z.object({
  name: z.string().nullable(),
  before: z.number().positive().nullable(),
  after: z.number().positive().nullable(),
})

export type ZoneChange = z.infer<typeof ZoneChange>

/**
 * A new value for one Threshold that recent Activities show it has likely
 * moved to, waiting for the Athlete's approval. TrainWise follows the
 * Threshold set at the Provider, so approving it says to change it there.
 */
export const ThresholdProposal = z.object({
  id: z.uuid(),
  sport: ThresholdSport,
  /** Which Threshold: `power`, in watts, `pace`, in metres per second, or `heart rate`, in beats per minute, which only a run's Threshold Test proposes; any short word, so a new one never stops an older phone's Update. */
  measure: z.string().min(1).max(32),
  current: z.number().positive(),
  proposed: z.number().positive(),
  /** How sure TrainWise is, `moderate` or `high`; any short word. */
  confidence: z.string().min(1).max(32),
  /** The Activities that show it, one a day, newest first. */
  evidence: z.array(ThresholdEvidence).min(1).max(42),
  /** The ceilings of the Zones set from this Threshold. */
  zones: z.array(ZoneChange).max(20),
  /** The current Season Plan's Workouts from tomorrow whose targets are set from this Threshold. */
  workoutIds: z.array(z.uuid()).max(500),
  /** Where the Athlete changes it, `intervals.icu`, after which TrainWise follows. */
  provider: z.string().min(1).max(64),
})

export type ThresholdProposal = z.infer<typeof ThresholdProposal>

/** A first threshold power, from a Threshold Test of an Athlete who has none, so with no current value; its Zones have only an after. */
export const FirstThresholdProposal = ThresholdProposal.omit({ current: true })

export type FirstThresholdProposal = z.infer<typeof FirstThresholdProposal>

/** The payload of the command that approves a Threshold Proposal; the Athlete then changes it at the Provider. */
export const ApproveThresholdProposal = z.object({ id: z.uuid() })

export type ApproveThresholdProposal = z.infer<typeof ApproveThresholdProposal>

/** The payload of the command that keeps the Threshold as it is; TrainWise proposes again only from newer Activities. */
export const DeclineThresholdProposal = z.object({ id: z.uuid() })

export type DeclineThresholdProposal = z.infer<typeof DeclineThresholdProposal>
