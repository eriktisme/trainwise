import { type Priority, ScenarioChange } from '@repo/contracts'

import { formatDayOfYear, formatHours, MINUS } from '@/format/format'
import { addDays, dateOf } from '@/plan/days'

/*
 * The what-ifs an Athlete can ask of their season, as PRODUCT.md section
 * 15.2 lists them, and each one in words. The Training Engine answers them
 * on the server; the phone only says what was asked.
 */

export type WhatIfKind = ScenarioChange['kind']

export const WHAT_IFS: readonly {
  readonly kind: WhatIfKind
  readonly title: string
  readonly detail: string
}[] = [
  {
    kind: 'sport-hours',
    title: 'Ride or run more, or less',
    detail: 'Hours a week, moved between your sports',
  },
  {
    kind: 'miss-week',
    title: 'Miss a week',
    detail: 'How your plan comes back after a week off',
  },
  {
    kind: 'goal-event-priority',
    title: 'Change a goal event’s priority',
    detail: 'Let another race shape your season',
  },
  {
    kind: 'another-strength',
    title: 'Add a strength session',
    detail: 'One more each week',
  },
  {
    kind: 'less-volume',
    title: 'Train less overall',
    detail: 'A lighter season, as a share of usual',
  },
]

/** The what-if as route params, which are all strings. */
export const paramsOf = (change: ScenarioChange): Record<string, string> =>
  Object.fromEntries(
    Object.entries(change).map(([key, value]) => [key, String(value)])
  )

type Params = Readonly<Record<string, string | string[] | undefined>>

const textOf = (params: Params, key: string) => {
  const value = params[key]
  return typeof value === 'string' ? value : undefined
}

const numberOf = (params: Params, key: string) => {
  const value = textOf(params, key)
  return value === undefined ? undefined : Number(value)
}

/** The what-if a route's params name, or undefined when they name none the API would take. */
export const changeOf = (params: Params): ScenarioChange | undefined => {
  const raw = {
    kind: textOf(params, 'kind'),
    sport: textOf(params, 'sport'),
    hours: numberOf(params, 'hours'),
    weekOf: textOf(params, 'weekOf'),
    goalEventId: textOf(params, 'goalEventId'),
    priority: textOf(params, 'priority'),
    share: numberOf(params, 'share'),
    focus: textOf(params, 'focus'),
  }
  const parsed = ScenarioChange.safeParse(
    Object.fromEntries(
      Object.entries(raw).filter(([, value]) => value !== undefined)
    )
  )
  return parsed.success ? parsed.data : undefined
}

const PRIORITY_WORDS: Readonly<Record<Priority, string>> = {
  A: 'an A race',
  B: 'a B race',
  C: 'a C race',
}

export interface ChangeFacts {
  readonly goalEvents: readonly { readonly id: string; readonly name: string }[]
  /** YYYY-MM-DD. */
  readonly today: string
}

/** "Ride 2 h more a week" or "Miss the week of 18 January": the what-if as the Athlete would ask it. */
export const questionOf = (
  change: ScenarioChange,
  { goalEvents, today }: ChangeFacts
): string => {
  switch (change.kind) {
    case 'sport-hours':
      return `${change.sport === 'running' ? 'Run' : 'Ride'} ${formatHours(Math.abs(change.hours))} ${change.hours > 0 ? 'more' : 'less'} a week`
    case 'miss-week':
      return `Miss the week of ${formatDayOfYear(dateOf(change.weekOf), dateOf(today))}`
    case 'goal-event-priority': {
      const name =
        goalEvents.find(({ id }) => id === change.goalEventId)?.name ??
        'your goal event'
      return `Make ${name} ${PRIORITY_WORDS[change.priority]}`
    }
    case 'another-strength':
      return 'Add a strength session each week'
    case 'strength-focus':
      return `Make every strength session ${change.focus}`
    default:
      return `Train at ${percentOf(change.share)} of usual`
  }
}

/** "80%", from a share such as 0.8. */
export const percentOf = (share: number): string =>
  `${Math.round(share * 100)}%`

/** "+2 h" or "−1.5 h", a change in hours a week. */
export const signedHours = (hours: number): string =>
  `${hours > 0 ? '+' : MINUS}${formatHours(Math.abs(hours))}`

/** The bounds the API takes, in its steps. */
export const HOURS_STEP = 0.5
export const MOST_HOURS_CHANGE = 20
export const SHARE_STEP = 0.05
export const LEAST_SHARE = 0.5
export const MOST_SHARE = 0.95
// Fewer hours a week than this leave the engine nothing worth planning.
const LEAST_HOURS_LEFT = 1

/** The next hours change a step up or down, skipping zero, which asks nothing; undefined past the API's bounds or under an hour a week left. */
export const stepHours = (
  hours: number,
  by: 1 | -1,
  hoursPerWeek: number | undefined
): number | undefined => {
  let next = hours + by * HOURS_STEP
  if (next === 0) next += by * HOURS_STEP
  if (Math.abs(next) > MOST_HOURS_CHANGE) return undefined
  if (
    hoursPerWeek !== undefined &&
    by < 0 &&
    hoursPerWeek + next < LEAST_HOURS_LEFT
  )
    return undefined
  return next
}

/** The next share a step up or down, rounded to the step so it stays one the API takes; undefined past the bounds. */
export const stepShare = (share: number, by: 1 | -1): number | undefined => {
  const next = Math.round((share + by * SHARE_STEP) * 20) / 20
  return next < LEAST_SHARE || next > MOST_SHARE ? undefined : next
}

const isMonday = (day: string) => dateOf(day).getDay() === 1

/**
 * The Weeks a what-if may miss: each whole Week of the plan still to come,
 * leaving out those the Athlete already has time off for all of, which the
 * engine would refuse.
 */
export const weeksToMiss = (
  mondays: readonly string[],
  timeOff: readonly {
    readonly startsOn: string
    readonly endsOn: string | null
  }[],
  today: string
): string[] =>
  mondays.filter(
    (monday) =>
      isMonday(monday) &&
      monday > today &&
      !timeOff.some(
        ({ startsOn, endsOn }) =>
          startsOn <= monday &&
          (endsOn === null || addDays(monday, 6) <= endsOn)
      )
  )
