import type { ThresholdSport } from '@repo/contracts'

import type { Database } from '@/db/database'
import { athleteProfile, sportThresholds } from '@/db/schema'

export type SportThresholdsRow = typeof sportThresholds.$inferSelect

export interface PhoneThresholds {
  readonly restingHeartRate: number | null
  readonly mirroredAt: Date
  /** Running first, then cycling, as the profile shows them. */
  readonly sports: readonly SportThresholdsRow[]
}

const ORDER: readonly ThresholdSport[] = ['running', 'cycling']

/** The Thresholds and Zones on the phone, or undefined until the first ones arrive. */
export const readThresholds = (db: Database): PhoneThresholds | undefined => {
  const profile = db.select().from(athleteProfile).get()
  if (profile === undefined) return undefined
  const rows = db.select().from(sportThresholds).all()
  return {
    restingHeartRate: profile.restingHeartRate,
    mirroredAt: profile.thresholdsMirroredAt,
    // Hermes has no toSorted, so this orders by walking ORDER.
    sports: ORDER.flatMap((sport) => rows.filter((row) => row.sport === sport)),
  }
}

export const THRESHOLD_TABLES = [athleteProfile, sportThresholds]
