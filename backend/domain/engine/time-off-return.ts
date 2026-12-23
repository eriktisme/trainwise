import { type Day, dayNumber, dayOf } from './days'
import type { BeforeTimeOff, Interruption, PlanInput } from './inputs'
import { withPain } from './pain'
import {
  FLOOR_LOAD,
  isMedical,
  RAMP_WINDOW_WEEKS,
  restartDays,
  RETURN_DAYS,
  RETURN_SHARES,
  stillTrains,
} from './rules'

/** Time off long enough to come back from in steps, by day. */
interface SteppedTimeOff {
  readonly start: number
  readonly end: number
  /** How many days each of `RETURN_SHARES` lasts. */
  readonly step: number
}

const steppedOf = (interruption: Interruption): SteppedTimeOff | null => {
  // A Pain Report's few days are not time off the Athlete took.
  if (
    interruption.endsOn === null ||
    interruption.type === 'pain' ||
    stillTrains(interruption)
  )
    return null
  const start = dayNumber(interruption.startsOn)
  const end = dayNumber(interruption.endsOn)
  const length = end - start + 1
  if (length < RETURN_DAYS[0] || length > RETURN_DAYS[1]) return null
  return {
    start,
    end,
    step: isMedical(interruption) ? length : Math.ceil(length / 2),
  }
}

/** The days after an Interruption without a hard session: every step of the return, or else its easy days. */
export const easyDaysAfter = (
  interruption: Interruption,
  length: number
): number => {
  const easy = restartDays(interruption, length)
  const stepped = steppedOf(interruption)
  return easy === 0 || stepped === null
    ? easy
    : Math.max(easy, RETURN_SHARES.length * stepped.step)
}

/** How much of the training before time off this day may hold: 1 outside a return. */
export const returnShareOn = (
  interruptions: readonly Interruption[],
  n: number
): number =>
  Math.min(
    1,
    ...interruptions.flatMap((each) => {
      const stepped = steppedOf(each)
      if (stepped === null || n <= stepped.end) return []
      return (
        RETURN_SHARES[Math.floor((n - stepped.end - 1) / stepped.step)] ?? []
      )
    })
  )

const isOff = (interruptions: readonly Interruption[], n: number): boolean =>
  interruptions.some(
    (each) =>
      !stillTrains(each) &&
      dayNumber(each.startsOn) <= n &&
      (each.endsOn === null || n <= dayNumber(each.endsOn))
  )

/** Whether a day's training says how much the Athlete usually does: not time off, nor the return from it. */
export const isUsual = (
  interruptions: readonly Interruption[],
  n: number
): boolean => !isOff(interruptions, n) && returnShareOn(interruptions, n) === 1

/** The first day of the time off the plan starts in or returns from; null when it does neither. */
export const timeOffBefore = (raw: PlanInput): Day | null => {
  const { interruptions } = withPain(raw)
  let from = dayNumber(raw.startsOn)
  const start = from
  while (!isUsual(interruptions, from - 1)) from -= 1
  return from === start ? null : dayOf(from)
}

/** The share of the training before time off a Week from this Monday may hold, over its days that are not time off. */
export const returnShareIn = (
  { interruptions, startsOn }: PlanInput,
  monday: number
): number => {
  const days = Array.from({ length: 7 }, (_, i) => monday + i).filter(
    (n) => n >= dayNumber(startsOn) && !isOff(interruptions, n)
  )
  return (
    days.reduce((sum, n) => sum + returnShareOn(interruptions, n), 0) /
    Math.max(1, days.length)
  )
}

/**
 * The most each Week of a return may hold, asked in order with the loads of
 * the Weeks before it: its share of the busiest Week before the time off,
 * since the Weeks since hold too little to measure it against. Null once a
 * whole Week is back at 100%, or when no return runs.
 */
export const returnCaps = (raw: PlanInput, history: readonly number[]) => {
  const input = withPain(raw)
  const { interruptions, startsOn } = input
  const start = dayNumber(startsOn)
  const from = timeOffBefore(raw)
  let off = isOff(interruptions, start - 1)
  let busiest: number | null =
    from === null
      ? null
      : Math.max(0, ...(input.beforeTimeOff?.weeklyLoads ?? history))
  return (
    week: { readonly startsOn: Day; readonly kind: string },
    loads: readonly number[]
  ): { readonly cap: number; readonly busiest: number } | null => {
    const monday = dayNumber(week.startsOn)
    const lastOff = [6, 5, 4, 3, 2, 1, 0]
      .map((i) => monday + i)
      .find((n) => n >= start && isOff(interruptions, n))
    if (lastOff !== undefined) {
      if (!off) busiest = Math.max(0, ...loads.slice(-RAMP_WINDOW_WEEKS))
      off = true
      return null
    }
    // Time off too short or too long to come back from in steps.
    if (
      off &&
      returnShareOn(interruptions, monday - 1) === 1 &&
      returnShareOn(interruptions, Math.max(monday, start)) === 1
    )
      busiest = null
    off = false
    if (busiest === null) return null
    const share = returnShareIn(input, monday)
    const limit = {
      cap: Math.max(Math.floor(busiest * share), FLOOR_LOAD),
      busiest,
    }
    if (share === 1 && week.kind !== 'recovery') busiest = null
    return limit
  }
}

/** What the Athlete did in the four weeks before `from`, which their return is measured against. */
export const beforeTimeOffOf = (
  day: Day,
  activities: readonly {
    readonly on: string
    readonly trainingLoad: number
  }[],
  runs: readonly { readonly on: string; readonly minutes: number }[],
  rides: readonly { readonly on: string; readonly minutes: number }[]
): BeforeTimeOff => {
  const from = dayNumber(day)
  const first = from - 7 * RAMP_WINDOW_WEEKS
  const within = <T extends { readonly on: string }>(list: readonly T[]) =>
    list.filter(({ on }) => dayNumber(on) >= first && dayNumber(on) < from)
  const longest = (list: readonly { on: string; minutes: number }[]) =>
    Math.max(0, ...within(list).map(({ minutes }) => minutes))
  return {
    weeklyLoads: Array.from({ length: RAMP_WINDOW_WEEKS }, (_, week) =>
      Math.round(
        within(activities)
          .filter(({ on }) => Math.floor((dayNumber(on) - first) / 7) === week)
          .reduce((sum, { trainingLoad }) => sum + trainingLoad, 0)
      )
    ),
    longestRun: longest(runs),
    longestRide: longest(rides),
  }
}
