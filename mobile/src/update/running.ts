import { useSyncExternalStore } from 'react'

/*
 * Whether an Update is running, for the mark in the bar to show it. Kept in
 * memory, as it means nothing once the app has closed.
 */
let running = 0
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
