/** How many requests TrainWise may send Intervals.icu in each window, across every Athlete. */
export interface RequestLimits {
  readonly perDay: number
  readonly perQuarterHour: number
  readonly perSecond: number
}

/*
 * Below Intervals.icu's own limits, which providers/README.md explains: the
 * API's connect and disconnect calls do not ask the budget, so they keep the rest.
 */
export const INTERVALS_LIMITS: RequestLimits = {
  perDay: 4000,
  perQuarterHour: 2000,
  perSecond: 5,
}

export const SECOND_MS = 1000
export const QUARTER_HOUR_MS = 15 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

export type Permit =
  | { readonly granted: true }
  | { readonly granted: false; readonly waitMs: number }

/**
 * Whether one more request fits, given when the last day's requests were sent,
 * oldest first, and until when Intervals.icu asked everyone to wait.
 */
export const decide = (
  sentAt: readonly number[],
  pausedUntil: number,
  now: number,
  limits: RequestLimits = INTERVALS_LIMITS
): Permit => {
  const waits = [pausedUntil - now]
  for (const [limit, windowMs] of [
    [limits.perSecond, SECOND_MS],
    [limits.perQuarterHour, QUARTER_HOUR_MS],
    [limits.perDay, DAY_MS],
  ] as const) {
    const inWindow = sentAt.filter((at) => at > now - windowMs)
    // The request whose leaving the window makes room for one more.
    const blocking = inWindow.at(-limit)
    if (inWindow.length >= limit && blocking !== undefined)
      waits.push(blocking + windowMs - now)
  }
  const waitMs = Math.max(...waits)
  return waitMs > 0 ? { granted: false, waitMs } : { granted: true }
}

/** How long Intervals.icu asked to wait, from Retry-After in seconds or as a date, or a minute if it did not say. */
export const retryAfterMs = (header: string | null, now: number): number => {
  const fallback = 60 * SECOND_MS
  if (header === null || header.trim() === '') return fallback
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(SECOND_MS, seconds * SECOND_MS)
  const at = Date.parse(header)
  return Number.isNaN(at) ? fallback : Math.max(SECOND_MS, at - now)
}
