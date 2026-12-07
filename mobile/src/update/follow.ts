import type { UpdateOutcome } from './update'

/**
 * Runs `run` now, or, when it is already running, once more right after it,
 * so an ask that arrives mid-run still sees what changed since that run
 * started. Every ask during one run shares the one rerun.
 */
export const coalesced = <T>(run: () => Promise<T>): (() => Promise<T>) => {
  let current: Promise<T> | undefined
  let rerun: Promise<T> | undefined
  const start = (): Promise<T> => {
    const started = run().finally(() => {
      if (current === started) current = undefined
    })
    current = started
    return started
  }
  return () => {
    if (current === undefined) return start()
    rerun ??= current
      .catch(() => undefined)
      .then(() => {
        rerun = undefined
        return start()
      })
    return rerun
  }
}

// Often enough that the count on Home keeps moving, and with pages of 1,000 well inside the API's 60 Updates a minute.
export const FOLLOW_IMPORT_MS = 5000
// The API asked to slow down, so the next look waits longer, and the notice stays as it was meanwhile.
export const FOLLOW_RATE_LIMITED_MS = 30_000
// An Import whose count has not moved for this long has most likely stopped; the hourly sweep will say so.
export const QUIET_MS = 10 * 60 * 1000

/** The count the phone last saw an Import at, and since when it has stayed there. */
export interface Seen {
  readonly activities: number
  readonly since: number
}

/**
 * How long to wait before the next Update that follows an Import, or
 * undefined to stop following: when it is not running, when the phone is
 * offline, since getting signal back updates anyway, or when its count has
 * not moved for a while.
 */
export const nextFollow = ({
  progress,
  outcome,
  seen,
  now,
}: {
  readonly progress:
    | { readonly status: string; readonly activities: number }
    | undefined
  readonly outcome: UpdateOutcome
  readonly seen: Seen | undefined
  readonly now: number
}): { readonly afterMs: number; readonly seen: Seen } | undefined => {
  if (progress?.status !== 'running') return undefined
  if (!outcome.ok && outcome.reason !== 'rate limited') return undefined
  const moved = seen === undefined || seen.activities !== progress.activities
  const next = moved ? { activities: progress.activities, since: now } : seen
  if (now - next.since > QUIET_MS) return undefined
  return {
    afterMs: outcome.ok ? FOLLOW_IMPORT_MS : FOLLOW_RATE_LIMITED_MS,
    seen: next,
  }
}
