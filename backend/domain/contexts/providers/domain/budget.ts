/** How many requests TrainWise may send Intervals.icu in each window, across every Athlete. */
export interface RequestLimits {
  readonly perDay: number
  readonly perQuarterHour: number
  readonly perSecond: number
}

/*
 * Below Intervals.icu's own limits, which providers/README.md explains: the
 * API's connect and disconnect calls do not ask the budget, so they keep the rest.
 * At a request per 500 Activities, a day still allows hundreds of Imports.
 */
export const INTERVALS_LIMITS: RequestLimits = {
  perDay: 4000,
  perQuarterHour: 2000,
  perSecond: 5,
}

/**
 * What the background lane may take on top: a pace of its own, so the two
 * lanes together stay well under Intervals.icu's 10 a second, and a share of
 * the day, which leaves at least 3,000 requests for the work an Athlete waits on.
 * Measuring five years, about 3,650 Activities with 250 runs in the last year,
 * takes about 360 requests once, so a few Athletes may connect on one day; that
 * is reasoning from the batch sizes, not a measurement.
 */
export interface BackgroundLimits {
  readonly perDay: number
  readonly perSecond: number
}

export const BACKGROUND_LIMITS: BackgroundLimits = {
  perDay: 1000,
  perSecond: 2,
}

/** Both lanes' limits with each second's pace `factor` times as fast, and the quarter hour's and the day's as they are. */
export const pacedBy = (
  factor: number
): {
  readonly limits: RequestLimits
  readonly background: BackgroundLimits
} => ({
  limits: {
    ...INTERVALS_LIMITS,
    perSecond: INTERVALS_LIMITS.perSecond * factor,
  },
  background: {
    ...BACKGROUND_LIMITS,
    perSecond: BACKGROUND_LIMITS.perSecond * factor,
  },
})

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
 * last day. `last` is the lane an Athlete waits on; `background` keeps the
 * background lane's own last time and its count against its daily share.
 */
export interface BudgetState {
  readonly last: number | null
  readonly pausedUntil: number
  readonly minutes: readonly Bucket[]
  readonly quarters: readonly Bucket[]
  readonly background: {
    readonly last: number | null
    readonly quarters: readonly Bucket[]
  }
}

export const EMPTY_BUDGET: BudgetState = {
  last: null,
  pausedUntil: 0,
  minutes: [],
  quarters: [],
  background: { last: null, quarters: [] },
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

const windowsOf = (limits: RequestLimits) => ({
  minute: {
    limit: limits.perQuarterHour,
    windowMs: QUARTER_HOUR_MS,
    bucketMs: MINUTE_MS,
  },
  quarter: {
    limit: limits.perDay,
    windowMs: DAY_MS,
    bucketMs: QUARTER_HOUR_MS,
  },
})

const shareOf = (background: BackgroundLimits): Window => ({
  limit: background.perDay,
  windowMs: DAY_MS,
  bucketMs: QUARTER_HOUR_MS,
})

const after = (last: number | null, perSecond: number, now: number) =>
  last === null ? now : last + Math.ceil(SECOND_MS / perSecond)

// The earliest time from `at` on when one more request fits every window.
const fitAll = (
  from: number,
  windows: readonly (readonly [readonly Bucket[], Window])[]
) => {
  let at = from
  for (;;) {
    const fitted = windows.reduce(
      (candidate, [buckets, w]) => fitWindow(buckets, candidate, w),
      at
    )
    if (fitted === at) return at
    at = fitted
  }
}

/**
 * Reserves the next request: when it may be sent, at `now` or later, and the
 * budget with it counted. Each reservation comes after the one before, at
 * least a per-second share apart, so takers that ask at the same moment each
 * get their own time and never have to ask again. The background lane's
 * requests never push it later, except by what they count in a window.
 */
export const reserve = (
  state: BudgetState,
  now: number,
  limits: RequestLimits = INTERVALS_LIMITS
): { readonly at: number; readonly state: BudgetState } => {
  const { minute, quarter } = windowsOf(limits)
  // Only buckets that a request from now on could still share a window with.
  const minutes = overlapping(state.minutes, now, minute)
  const quarters = overlapping(state.quarters, now, quarter)
  const at = fitAll(
    Math.max(now, state.pausedUntil, after(state.last, limits.perSecond, now)),
    [
      [minutes, minute],
      [quarters, quarter],
    ]
  )
  return {
    at,
    state: {
      ...state,
      last: at,
      minutes: counted(minutes, at, MINUTE_MS),
      quarters: counted(quarters, at, QUARTER_HOUR_MS),
    },
  }
}

/**
 * Reserves a request for work nobody is waiting on, such as measuring: after
 * every request already reserved for the work an Athlete waits on, at its own
 * slower pace, and within its daily share, so the rest of the day stays for
 * Imports, Syncs and Deliveries. Past `longestWaitMs`, the time is answered
 * but not reserved, so a taker that will not wait costs nobody a request.
 */
export const reserveBackground = (
  state: BudgetState,
  now: number,
  longestWaitMs = Number.POSITIVE_INFINITY,
  limits: RequestLimits = INTERVALS_LIMITS,
  background: BackgroundLimits = BACKGROUND_LIMITS
): { readonly at: number; readonly state: BudgetState } => {
  const { minute, quarter } = windowsOf(limits)
  const share = shareOf(background)
  const minutes = overlapping(state.minutes, now, minute)
  const quarters = overlapping(state.quarters, now, quarter)
  const shared = overlapping(state.background.quarters, now, share)
  const at = fitAll(
    Math.max(
      now,
      state.pausedUntil,
      after(state.last, limits.perSecond, now),
      after(state.background.last, background.perSecond, now)
    ),
    [
      [minutes, minute],
      [quarters, quarter],
      [shared, share],
    ]
  )
  if (at - now > longestWaitMs) return { at, state }
  return {
    at,
    state: {
      ...state,
      minutes: counted(minutes, at, MINUTE_MS),
      quarters: counted(quarters, at, QUARTER_HOUR_MS),
      background: {
        last: at,
        quarters: counted(shared, at, QUARTER_HOUR_MS),
      },
    },
  }
}

/** When the background lane's daily share has room for `requests` more: `now`, or once enough of it is a day old. */
export const backgroundRoomAt = (
  state: BudgetState,
  now: number,
  requests: number,
  background: BackgroundLimits = BACKGROUND_LIMITS
): number => {
  const share = shareOf(background)
  const inWindow = overlapping(state.background.quarters, now, share)
  let count = inWindow.reduce((sum, bucket) => sum + bucket.count, 0)
  let at = now
  for (const bucket of inWindow) {
    if (count + requests <= share.limit) break
    count -= bucket.count
    at = bucket.start + share.bucketMs + share.windowMs
  }
  return at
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
