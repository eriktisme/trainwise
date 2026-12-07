import type { Thresholds } from '@/domain/contexts/athletes'

import { INTERVALS } from '../domain/connection'
import { thresholdsFromIntervals } from '../domain/intervals-thresholds'
import type { RequestBudget } from './import'
import type { AthletesConnections, IntervalsAthleteApi, Secrets } from './ports'

// Longer than this, and the queue waits instead, so a busy budget never holds a consumer.
const LONGEST_WAIT_MS = 10_000

export interface SyncThresholdsPorts {
  readonly athleteId: string
  readonly connections: Pick<AthletesConnections, 'find'>
  readonly intervals: IntervalsAthleteApi
  readonly secrets: Pick<Secrets, 'openToken'>
  /** Copies them into the Athlete Profile, the one way a Threshold changes. */
  readonly mirror: (thresholds: Thresholds) => Promise<void>
  /** The same budget every Import asks, so a Sync never pushes TrainWise past Intervals.icu's limits. */
  readonly budget: RequestBudget
  readonly now: () => number
  readonly sleep: (ms: number) => Promise<void>
}

/** What became of a Sync; only `mirrored` changed anything, and only `unavailable` is worth trying again. */
export type SyncingThresholds =
  | {
      readonly outcome: 'mirrored' | 'not connected' | 'refused' | 'unopenable'
    }
  | { readonly outcome: 'unavailable'; readonly retryAfterSeconds?: number }

/*
 * Copies the Athlete's Thresholds and Zones from Intervals.icu, whole, so
 * TrainWise always holds what Intervals.icu holds and never a value of its
 * own. Anything short of an answer from Intervals.icu changes nothing. It
 * holds no transaction: each port opens its own, so none waits on Intervals.icu.
 */
export const syncThresholds = async (
  ports: SyncThresholdsPorts
): Promise<SyncingThresholds> => {
  const connection = await ports.connections.find(INTERVALS)
  if (connection === undefined) return { outcome: 'not connected' }
  const token = await ports.secrets
    .openToken(connection.sealedAccessToken, ports.athleteId)
    .catch(() => undefined)
  if (token === undefined) return { outcome: 'unopenable' }
  const waitMs = (await ports.budget.reserve()) - ports.now()
  if (waitMs > LONGEST_WAIT_MS)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(waitMs / 1000),
    }
  if (waitMs > 0) await ports.sleep(waitMs)
  const read = await ports.intervals.athlete(
    token,
    connection.providerAthleteId
  )
  if (read.outcome === 'rate limited') {
    // Holds every Import and Sync back as long, as an Import does.
    await ports.budget.pauseUntil(ports.now() + read.retryAfterMs)
    return {
      outcome: 'unavailable',
      retryAfterSeconds: Math.ceil(read.retryAfterMs / 1000),
    }
  }
  if (read.outcome !== 'found') return read
  await ports.mirror(thresholdsFromIntervals(read.athlete))
  return { outcome: 'mirrored' }
}
