/**
 * What `load` answers, shared by every screen that shows it, and only while
 * one is open: an answer that comes after the last has closed, or after a
 * newer load, is dropped.
 */
export const offerStore = <T>(load: () => Promise<T>) => {
  let state: T | 'loading' = 'loading'
  let current = 0
  const listeners = new Set<() => void>()

  const reload = async (): Promise<void> => {
    current += 1
    const asked = current
    const answer = await load()
    if (asked !== current) return
    state = answer
    for (const listener of listeners) listener()
  }

  const subscribe = (onChange: () => void) => {
    listeners.add(onChange)
    // Asked each time the paywall opens, since a price or a used trial may have changed.
    if (listeners.size === 1) void reload()
    return () => {
      listeners.delete(onChange)
      if (listeners.size > 0) return
      current += 1
      state = 'loading'
    }
  }

  return { subscribe, read: () => state, reload }
}
