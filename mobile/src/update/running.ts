import { useSyncExternalStore } from 'react'

/*
 * Whether an Update is running, for the mark in the bar to show it. Kept in
 * memory, as it means nothing once the app has closed.
 */
let running = 0
let pulledAt: Date | undefined
const listeners = new Set<() => void>()

const tell = () => {
  for (const listener of listeners) listener()
}

/** Runs `work`, counting it as an Update while it does. */
export const whileRunning = async <T>(work: () => Promise<T>): Promise<T> => {
  running += 1
  tell()
  try {
    return await work()
  } finally {
    running -= 1
    tell()
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True while any Update runs. */
export const useUpdating = (): boolean =>
  useSyncExternalStore(subscribe, () => running > 0)

/** Remembers that an Update the Athlete pulled for has just worked, for the bar to say when. */
export const pulled = (at: Date): void => {
  pulledAt = at
  tell()
}

/** When the last pull to refresh brought the phone up to date, while the app has been open. */
export const usePulledAt = (): Date | undefined =>
  useSyncExternalStore(subscribe, () => pulledAt)
