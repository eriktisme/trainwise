/**
 * Every feature flag the app reads, by its key in PostHog.
 * A flag on for everyone is removed, with every check that reads it.
 */
export const FLAGS = [
  'progress-bests',
  'progress-getting-fitter',
  'progress-easy-and-hard',
] as const

export type Flag = (typeof FLAGS)[number]

/** Where the last flags PostHog answered are kept, so they hold offline and after a restart. */
export interface FlagStore {
  readonly getItemSync: (key: string) => string | null
  readonly setItemSync: (key: string, value: string) => void
  readonly removeItemSync: (key: string) => void
}

/** PostHog's answer: the flags on for this person, and whether asking failed. */
export interface FlagAnswer {
  readonly flags: readonly string[]
  readonly errorsLoading: boolean
}

const KEY = 'feature flags'

const read = (store: FlagStore): ReadonlySet<string> => {
  try {
    const kept: unknown = JSON.parse(store.getItemSync(KEY) ?? '[]')
    return new Set(
      Array.isArray(kept)
        ? kept.filter((flag): flag is string => typeof flag === 'string')
        : []
    )
  } catch {
    return new Set()
  }
}

/**
 * Reads each flag from the last answer PostHog gave, so a flagged feature
 * shows the same offline. A flag is off until PostHog has said it is on, and
 * a failed answer changes nothing.
 */
export const flagReader = (store: FlagStore) => {
  let on = read(store)
  const listeners = new Set<() => void>()
  const changed = () => {
    for (const listener of listeners) listener()
  }
  return {
    isOn: (flag: string): boolean => on.has(flag),
    remember: ({ flags, errorsLoading }: FlagAnswer): void => {
      if (errorsLoading) return
      on = new Set(flags)
      store.setItemSync(KEY, JSON.stringify([...on]))
      changed()
    },
    /** Signing out forgets them, since they were the last person's. */
    forget: (): void => {
      on = new Set()
      store.removeItemSync(KEY)
      changed()
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
