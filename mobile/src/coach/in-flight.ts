import { useSyncExternalStore } from 'react'

// Only in memory, so a turn the app closed on while it streamed is no longer flying once it opens again.
let flying: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

const replace = (next: ReadonlySet<string>) => {
  flying = next
  for (const listener of listeners) listener()
}

/** Marks a message as being sent; false when it already is, so it is never sent twice at once. */
export const takeOff = (id: string): boolean => {
  if (flying.has(id)) return false
  replace(new Set([...flying, id]))
  return true
}

/** Marks a message as no longer being sent. */
export const land = (id: string): void => {
  const next = new Set(flying)
  next.delete(id)
  replace(next)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The IDs of the messages this app is sending now. */
export const useInFlight = (): ReadonlySet<string> =>
  useSyncExternalStore(subscribe, () => flying)
