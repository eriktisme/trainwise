import type { Athlete } from '@repo/contracts'

import type { ApiResult } from '@/api/client'
import type { PhoneDatabase } from '@/update/update'

import { hasSubscription, replaceEntitlement } from './entitlement'

/** How long a purchase is waited for before the Athlete may leave it to arrive by itself. */
export const ACCESS_WAIT_MS = 20_000
// Doubles after each, so one wait asks 3 times of the 5 a minute the API allows, and leaves room for Check again.
const FIRST_GAP_MS = 3000

const askAgainAt = new WeakMap<object, number>()

/** Has TrainWise read the Entitlement at RevenueCat now, and keeps the answer, with an `update` after one that brought a subscription. False when it did not answer, or asked to wait and that is not over. */
export const refreshWith = async (
  db: PhoneDatabase,
  ask: () => Promise<ApiResult<Athlete>>,
  update: () => unknown
): Promise<boolean> => {
  if (Date.now() < (askAgainAt.get(db) ?? 0)) return false
  const answer = await ask()
  if (!answer.ok) {
    askAgainAt.set(db, Date.now() + (answer.retryAfterSeconds ?? 0) * 1000)
    return false
  }
  const { entitlement } = answer.data
  if (entitlement === undefined) return false
  db.transaction((tx) => replaceEntitlement(tx, entitlement))
  // One already on its way may hold the Entitlement from before, so the last word is a newer one's.
  if (hasSubscription(db, new Date())) void update()
  return true
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Asks until a purchase has arrived, or it has taken too long. */
export const askUntil = async (
  arrived: () => boolean,
  ask: () => Promise<unknown>
): Promise<void> => {
  const until = Date.now() + ACCESS_WAIT_MS
  for (let gap = FIRST_GAP_MS; !arrived() && Date.now() < until; gap *= 2) {
    await Promise.race([ask(), sleep(until - Date.now())])
    if (!arrived()) await sleep(Math.min(gap, Math.max(0, until - Date.now())))
  }
}
