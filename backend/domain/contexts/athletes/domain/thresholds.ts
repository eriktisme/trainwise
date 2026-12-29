import {
  SportThresholds as SportThresholdsShape,
  Thresholds as ThresholdsShape,
} from '@repo/contracts'

import { canonical } from '@/domain/platform/canonical'
import { isoInstant } from '@/domain/platform/time-zone'

/** The Sports whose Thresholds and Zones the Athlete Profile holds. */
export const THRESHOLD_SPORTS = ['running', 'cycling'] as const

export type ThresholdSport = (typeof THRESHOLD_SPORTS)[number]

/**
 * One Zone, by the top of its band in the unit its kind uses: a share of the
 * threshold pace or power in percent, or a heart rate in beats per minute.
 * The top Zone of a kind may have no ceiling, which is null.
 */
export interface Zone {
  /** The name the Provider gave it, such as "Endurance", or null if it gave none. */
  readonly name: string | null
  readonly upTo: number | null
}

/** A Sport's Thresholds and Zones, exactly as the Provider holds them; a value it has none for is null. */
export interface SportThresholds {
  readonly sport: ThresholdSport
  /** In metres per second, as Intervals.icu keeps it. */
  readonly thresholdPace: number | null
  /** In watts. */
  readonly thresholdPower: number | null
  readonly thresholdHeartRate: number | null
  readonly maxHeartRate: number | null
  /** Ceilings in percent of the threshold pace, slowest first. */
  readonly paceZones: readonly Zone[]
  /** Ceilings in percent of the threshold power, easiest first. */
  readonly powerZones: readonly Zone[]
  /** Ceilings in beats per minute, lowest first. */
  readonly heartRateZones: readonly Zone[]
  /** When they last changed at the Provider, if it says. */
  readonly setAt: Date | null
}

/** Everything the Provider says about the Athlete's Thresholds and Zones at one moment. */
export interface Thresholds {
  readonly restingHeartRate: number | null
  /** The Athlete's weight in kilograms, which a ride's Forecast carries up its climbs; null when the Provider holds none. */
  readonly weightKilograms: number | null
  readonly sports: readonly SportThresholds[]
}

/** The Thresholds the Athlete Profile holds, and when TrainWise last copied them from the Provider. */
export interface MirroredThresholds extends Thresholds {
  readonly mirroredAt: Date
}

/** Thrown, before anything is written, for Thresholds the Update could not carry to the phone. */
export class ThresholdsRefused extends Error {
  override readonly name = 'ThresholdsRefused'
}

/** Whether the Update's shape accepts them, so storing them can never stop the Athlete's Updates. */
export const canCarry = (thresholds: Thresholds): boolean =>
  ThresholdsShape.shape.restingHeartRate.safeParse(thresholds.restingHeartRate)
    .success &&
  thresholds.sports.every(
    (each) =>
      SportThresholdsShape.safeParse({
        ...each,
        setAt: each.setAt === null ? null : isoInstant(each.setAt),
      }).success
  )

const comparable = (thresholds: Thresholds): string =>
  canonical({
    restingHeartRate: thresholds.restingHeartRate,
    weightKilograms: thresholds.weightKilograms,
    sports: thresholds.sports
      .map((each) => ({
        ...each,
        setAt: each.setAt === null ? null : isoInstant(each.setAt),
      }))
      .toSorted(
        (a, b) =>
          THRESHOLD_SPORTS.indexOf(a.sport) - THRESHOLD_SPORTS.indexOf(b.sport)
      ),
  })

/** Whether mirroring `next` over `held` would change anything, so a Sync that finds nothing new announces nothing. */
export const sameThresholds = (
  held: Thresholds | undefined,
  next: Thresholds
): boolean => held !== undefined && comparable(held) === comparable(next)

/** Which Threshold of a Sport a change is to: `pace` in metres per second, `power` in watts, or `heart rate` in beats per minute. */
export const THRESHOLD_MEASURES = ['pace', 'power', 'heart rate'] as const

export type ThresholdMeasure = (typeof THRESHOLD_MEASURES)[number]

/** One Threshold taking a new value, as the Athlete's Threshold history keeps it. */
export interface ThresholdChange {
  readonly sport: ThresholdSport
  readonly measure: ThresholdMeasure
  readonly value: number
  readonly setAt: Date
}

const valueOf = (
  sport: SportThresholds,
  measure: ThresholdMeasure
): number | null =>
  measure === 'pace'
    ? sport.thresholdPace
    : measure === 'power'
      ? sport.thresholdPower
      : sport.thresholdHeartRate

/**
 * The changes mirroring `next` adds to the history whose latest change of
 * each Sport and measure is in `latest`: every value that differs, a value
 * the Provider no longer holds left out. Each is dated when the Provider
 * says the Sport last changed, or `at`, the mirroring, when it says nothing
 * or names a time no later than the change it follows, since that time moves
 * for a change to any of the Sport's settings.
 */
export const thresholdChangesOf = (
  latest: readonly ThresholdChange[],
  next: Thresholds,
  at: Date
): ThresholdChange[] =>
  next.sports.flatMap((sport) =>
    THRESHOLD_MEASURES.flatMap((measure) => {
      const value = valueOf(sport, measure)
      const before = latest.find(
        (each) => each.sport === sport.sport && each.measure === measure
      )
      if (value === null || value === before?.value) return []
      const setAt =
        sport.setAt !== null &&
        (before === undefined || sport.setAt > before.setAt)
          ? sport.setAt
          : at
      return [{ sport: sport.sport, measure, value, setAt }]
    })
  )
