import { Scenario, type ScenarioChange } from '@repo/contracts'
import { useSyncExternalStore } from 'react'

import { type ApiResult, callApi } from '@/api/client'
import { newId } from '@/outbox/send'
import { refused } from '@/ui/haptics'

/*
 * Each what-if asked of the server, by a key the asking screen makes, so the
 * answer screen reads it without asking again on every render. Nothing is
 * kept on the phone's database: a Scenario changes nothing, and asked again
 * it is worked out again from the plan as it is then.
 */

export type Explored =
  | { readonly state: 'waiting' }
  | { readonly state: 'done'; readonly result: ApiResult<Scenario> }

const asked = new Map<string, Explored>()
const listeners = new Set<() => void>()

// The answer screen shows one at a time, so a few are plenty to keep for going back.
const KEPT = 4

/** Asks the server what the what-if would do, and returns the key its answer is kept under. */
export const explore = (change: ScenarioChange): string => {
  const key = newId()
  asked.set(key, { state: 'waiting' })
  for (const old of [...asked.keys()].slice(0, -KEPT)) asked.delete(old)
  void callApi('/v1/scenarios', Scenario, {
    method: 'POST',
    body: { change },
  }).then((result) => {
    if (!asked.has(key)) return
    // The engine would not plan it: a refused form, as the haptics rules name one.
    if (result.ok && result.data.status === 'refused') refused()
    asked.set(key, { state: 'done', result })
    for (const listener of listeners) listener()
  })
  return key
}

const subscribe = (onChange: () => void) => {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

/** The answer kept under `key`, or undefined for a key this phone never asked, such as after the app restarted. */
export const useExplored = (key: string | undefined): Explored | undefined =>
  useSyncExternalStore(subscribe, () =>
    key === undefined ? undefined : asked.get(key)
  )
