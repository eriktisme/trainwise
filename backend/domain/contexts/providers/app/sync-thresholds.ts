import type { Thresholds } from '@/domain/contexts/athletes'

import { thresholdsFromIntervals } from '../domain/intervals-thresholds'
import {
  type AskIntervalsPorts,
  type Asking,
  askIntervals,
} from './ask-intervals'

export interface SyncThresholdsPorts extends AskIntervalsPorts {
  /** Copies them into the Athlete Profile, the one way a Threshold changes. */
  readonly mirror: (thresholds: Thresholds) => Promise<void>
}

/** What became of a Sync; only `mirrored` changed anything, and only `unavailable` is worth trying again. */
export type SyncingThresholds =
  | { readonly outcome: 'mirrored' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

// The athlete read, as askIntervals wants it.
export const readAccount =
  (ports: AskIntervalsPorts) =>
  async (token: string, providerAthleteId: string) => {
    const read = await ports.account.athlete(token, providerAthleteId)
    return read.outcome === 'found'
      ? ({ outcome: 'answered', value: read.athlete } as const)
      : read
  }

/*
 * Copies the Athlete's Thresholds and Zones from Intervals.icu, whole, so
 * TrainWise always holds what Intervals.icu holds and never a value of its
 * own. Anything short of an answer from Intervals.icu changes nothing.
 */
export const syncThresholds = async (
  ports: SyncThresholdsPorts
): Promise<SyncingThresholds> => {
  const asked = await askIntervals(ports, readAccount(ports), {
    accountLevel: true,
  })
  if (asked.outcome !== 'answered') return asked
  await ports.mirror(thresholdsFromIntervals(asked.value))
  return { outcome: 'mirrored' }
}

/** What checking the Connection came to: `working`, or why not. */
export type CheckingAccess =
  | { readonly outcome: 'working' }
  | Exclude<Asking<unknown>, { readonly outcome: 'answered' }>

/*
 * Reads the Athlete's account once, through the budget, as Intervals.icu's
 * APP_SCOPE_CHANGED asks. That webhook carries no time, so one arriving late,
 * after a reconnect, must not lose the new Connection: only a real refusal
 * of the token now marks it lost.
 */
export const checkAccess = async (
  ports: AskIntervalsPorts
): Promise<CheckingAccess> => {
  const asked = await askIntervals(ports, readAccount(ports), {
    accountLevel: true,
  })
  return asked.outcome === 'answered' ? { outcome: 'working' } : asked
}
