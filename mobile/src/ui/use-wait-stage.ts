import { useId, useSyncExternalStore } from 'react'

import { NOT_WAITING, type Stage, stageOf, type WaitTrack } from './wait-stage'

interface StageStore {
  readonly subscribe: (onChange: () => void) => () => void
  readonly read: (waiting: boolean) => Stage
}

// One per component using it, by its `useId`, dropped once it unmounts.
const stores = new Map<string, StageStore>()

const storeOf = (id: string): StageStore => {
  const known = stores.get(id)
  if (known !== undefined) return known
  let track: WaitTrack = NOT_WAITING
  let timer: ReturnType<typeof setTimeout> | undefined
  let wakeAt: number | null = null
  const listeners = new Set<() => void>()

  const wake = (at: number | null) => {
    if (at === wakeAt) return
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    wakeAt = at
    if (at === null) return
    timer = setTimeout(
      () => {
        wakeAt = null
        for (const listener of listeners) listener()
      },
      Math.max(0, at - Date.now())
    )
  }

  const store: StageStore = {
    subscribe: (onChange) => {
      listeners.add(onChange)
      return () => {
        listeners.delete(onChange)
        if (listeners.size > 0) return
        wake(null)
        stores.delete(id)
      }
    },
    // Reading records the time the wait began, so it is idempotent within one moment.
    read: (waiting) => {
      const reading = stageOf(track, waiting, Date.now())
      track = reading.track
      wake(reading.nextAt)
      return reading.stage
    },
  }
  stores.set(id, store)
  return store
}

/**
 * How a wait shows right now, as `stageOf` decides: hidden at first, then
 * shown for at least a moment, then taking longer, and the screen re-renders
 * as it moves on.
 */
export const useWaitStage = (waiting: boolean): Stage => {
  const store = storeOf(useId())
  return useSyncExternalStore(store.subscribe, () => store.read(waiting))
}
