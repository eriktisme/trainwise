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
export const MINUTE_MS = 60 * SECOND_MS
export const QUARTER_HOUR_MS = 15 * MINUTE_MS
export const DAY_MS = 24 * 60 * MINUTE_MS

/** Requests granted in one stretch of time, starting at `start`. */
export interface Bucket {
  readonly start: number
  readonly count: number
}

/**
 * What the budget remembers, small whatever the traffic: the last time it
 * granted, until when Intervals.icu asked everyone to wait, and how many it
 * granted per minute over the last quarter hour and per quarter hour over the
 * last day.
 */
export interface BudgetState {
  readonly last: number | null
  readonly pausedUntil: number
  readonly minutes: readonly Bucket[]
  readonly quarters: readonly Bucket[]
}

export const EMPTY_BUDGET: BudgetState = {
  last: null,
  pausedUntil: 0,
  minutes: [],
  quarters: [],
}

interface Window {
  readonly limit: number
  readonly windowMs: number
  readonly bucketMs: number
}

// A bucket counts in full while any of it is inside the window, so the count never falls short.
const overlapping = (buckets: readonly Bucket[], at: number, w: Window) =>
  buckets.filter((bucket) => bucket.start + w.bucketMs > at - w.windowMs)

// The earliest time from `at` on when one more request fits the window.
const fitWindow = (buckets: readonly Bucket[], at: number, w: Window) => {
  let candidate = at
  for (;;) {
    const inWindow = overlapping(buckets, candidate, w)
    const count = inWindow.reduce((sum, bucket) => sum + bucket.count, 0)
    const oldest = inWindow[0]
    if (count < w.limit || oldest === undefined) return candidate
    candidate = oldest.start + w.bucketMs + w.windowMs
  }
}

const counted = (buckets: readonly Bucket[], at: number, bucketMs: number) => {
  const start = at - (at % bucketMs)
  const last = buckets.at(-1)
  return last?.start === start
    ? [...buckets.slice(0, -1), { start, count: last.count + 1 }]
    : [...buckets, { start, count: 1 }]
}

/**
 * Reserves the next request: when it may be sent, at `now` or later, and the
 * budget with it counted. Each reservation comes after the one before, at
 * least a per-second share apart, so takers that ask at the same moment each
 * get their own time and never have to ask again.
 */
export const reserve = (
  state: BudgetState,
  now: number,
  limits: RequestLimits = INTERVALS_LIMITS
): { readonly at: number; readonly state: BudgetState } => {
  const minute: Window = {
    limit: limits.perQuarterHour,
    windowMs: QUARTER_HOUR_MS,
    bucketMs: MINUTE_MS,
  }
  const quarter: Window = {
    limit: limits.perDay,
    windowMs: DAY_MS,
    bucketMs: QUARTER_HOUR_MS,
  }
  // Only buckets that a request from now on could still share a window with.
  const minutes = overlapping(state.minutes, now, minute)
  const quarters = overlapping(state.quarters, now, quarter)
  const spacing = Math.ceil(SECOND_MS / limits.perSecond)
  let at = Math.max(
    now,
    state.pausedUntil,
    state.last === null ? now : state.last + spacing
  )
  for (;;) {
    const fitted = fitWindow(quarters, fitWindow(minutes, at, minute), quarter)
    if (fitted === at) break
    at = fitted
  }
  return {
    at,
    state: {
      last: at,
      pausedUntil: state.pausedUntil,
      minutes: counted(minutes, at, MINUTE_MS),
      quarters: counted(quarters, at, QUARTER_HOUR_MS),
    },
  }
}

/** Holds every later reservation back until `until`, after Intervals.icu answered 429. */
export const pause = (state: BudgetState, until: number): BudgetState =>
  until > state.pausedUntil ? { ...state, pausedUntil: until } : state

/** How long Intervals.icu asked to wait, from Retry-After in seconds or as a date, or a minute if it did not say. */
export const retryAfterMs = (header: string | null, now: number): number => {
  const fallback = 60 * SECOND_MS
  if (header === null || header.trim() === '') return fallback
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(SECOND_MS, seconds * SECOND_MS)
  const at = Date.parse(header)
  return Number.isNaN(at) ? fallback : Math.max(SECOND_MS, at - now)
}

/** For a taker that will not wait past `longestWaitMs`: a later time is answered but not reserved, so it costs no other taker a request. */
export const reserveWithin = (
  state: BudgetState,
  now: number,
  longestWaitMs: number,
  limits: RequestLimits = INTERVALS_LIMITS
): { readonly at: number; readonly state: BudgetState } => {
  const reserved = reserve(state, now, limits)
  return reserved.at - now > longestWaitMs
    ? { at: reserved.at, state }
    : reserved
}
