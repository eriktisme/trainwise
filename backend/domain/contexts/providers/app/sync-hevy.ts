import type { ProviderActivity } from '@/domain/contexts/training'

import { changesFromHevy, type HevyWorkoutEvent } from '../domain/hevy'
import {
  type AskHevyPorts,
  askHevy,
  type HevyAnswer,
  type HevyApi,
  type HevyKey,
  hevyKey,
} from './ask-hevy'

export interface SyncHevyPorts extends AskHevyPorts {
  readonly hevy: Pick<HevyApi, 'workoutEvents'>
  /** The last place the Athlete's Update has handed out, read before asking Hevy. */
  readonly position: () => Promise<number>
  /** The Athlete's IANA zone, or null while their phone has sent none. */
  readonly timeZone: () => Promise<string | null>
  /** Stores and removes as the Athlete, only while the Connection made at `connectedAt` still stands. */
  readonly write: (
    connectedAt: Date,
    change: {
      readonly store: readonly ProviderActivity[]
      readonly remove: readonly string[]
      readonly notRemovedAfter: number
    }
  ) => Promise<void>
}

/** How far back each read looks, in days: as far as matching looks, so a missed read is caught up by the next. */
export const HEVY_LOOKS_BACK_DAYS = 14

// Ten events a page, so 200 changes in a fortnight; past that the oldest wait for the next read.
const MOST_PAGES = 20

const DAY_MS = 24 * 60 * 60 * 1000

/** What a read came to; only `synced` changed anything, and only `unavailable` is worth trying again. */
export type SyncingHevy =
  | { readonly outcome: 'synced' }
  | Exclude<HevyKey, { outcome: 'opened' }>
  | Exclude<HevyAnswer<unknown>, { outcome: 'answered' | 'missing' }>

/*
 * Brings the Athlete's Hevy workouts of the last fortnight into TrainWise as
 * strength Activities, from Hevy's workout events, since Hevy sends no
 * webhooks. Each is stored once under Hevy's ID, so reading the same events
 * again changes nothing, and one deleted in Hevy is removed.
 */
export const syncHevyWorkouts = async (
  ports: SyncHevyPorts
): Promise<SyncingHevy> => {
  const notRemovedAfter = await ports.position()
  const timeZone = await ports.timeZone()
  const key = await hevyKey(ports)
  if (key.outcome !== 'opened') return key
  const since = new Date(ports.now() - HEVY_LOOKS_BACK_DAYS * DAY_MS)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
  const events: HevyWorkoutEvent[] = []
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const answer = await askHevy(
      key,
      ports.hevy.workoutEvents(key.accessToken, since, page)
    )
    if (answer.outcome === 'missing') break
    if (answer.outcome !== 'answered') return answer
    events.push(...answer.value.events)
    if (page >= answer.value.pageCount) break
  }
  await ports.write(key.connection.connectedAt, {
    ...changesFromHevy(events, timeZone),
    notRemovedAfter,
  })
  return { outcome: 'synced' }
}
