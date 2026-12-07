export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const

export type Weekday = (typeof WEEKDAYS)[number]

export const TIMES_OF_DAY = ['morning', 'midday', 'evening'] as const

export type TimeOfDay = (typeof TIMES_OF_DAY)[number]

export interface PreferredDay {
  readonly day: Weekday
  readonly times: readonly TimeOfDay[]
}

export interface Availability {
  readonly hoursPerWeek: number
  readonly preferredDays: readonly PreferredDay[]
  readonly doubleDays: readonly Weekday[]
  readonly gymAccess: boolean
}

export type AvailabilityRefusal =
  | 'hours out of range'
  | 'no preferred day'
  | 'listed twice'
  | 'day without time'
  | 'double day not preferred'

const MOST_HOURS_PER_WEEK = 40

const hasRepeats = (values: readonly string[]): boolean =>
  new Set(values).size !== values.length

export const whyRefused = (
  availability: Availability
): AvailabilityRefusal | undefined => {
  const { hoursPerWeek, preferredDays, doubleDays } = availability
  if (
    !Number.isInteger(hoursPerWeek * 2) ||
    hoursPerWeek <= 0 ||
    hoursPerWeek > MOST_HOURS_PER_WEEK
  )
    return 'hours out of range'
  if (preferredDays.length === 0) return 'no preferred day'
  const days = preferredDays.map(({ day }) => day)
  if (
    hasRepeats(days) ||
    hasRepeats(doubleDays) ||
    preferredDays.some(({ times }) => hasRepeats(times))
  )
    return 'listed twice'
  if (preferredDays.some(({ times }) => times.length === 0))
    return 'day without time'
  if (doubleDays.some((day) => !days.includes(day)))
    return 'double day not preferred'
  return undefined
}

const inOrder =
  <T extends string>(order: readonly T[]) =>
  (a: T, b: T): number =>
    order.indexOf(a) - order.indexOf(b)

// In the week's order, so the same Availability is stored the same way however the phone listed it.
export const inWeekOrder = (availability: Availability): Availability => ({
  hoursPerWeek: availability.hoursPerWeek,
  gymAccess: availability.gymAccess,
  preferredDays: availability.preferredDays
    .map(({ day, times }) => ({
      day,
      times: times.toSorted(inOrder(TIMES_OF_DAY)),
    }))
    .toSorted((a, b) => inOrder(WEEKDAYS)(a.day, b.day)),
  doubleDays: availability.doubleDays.toSorted(inOrder(WEEKDAYS)),
})

export const sameAvailability = (a: Availability, b: Availability): boolean =>
  JSON.stringify(inWeekOrder(a)) === JSON.stringify(inWeekOrder(b))
