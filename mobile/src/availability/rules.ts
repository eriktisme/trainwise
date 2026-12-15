import type {
  Availability,
  AvailabilityRefusal,
  TimeOfDay,
  Weekday,
} from '@repo/contracts'

export const WEEKDAYS: readonly Weekday[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]

export const TIMES_OF_DAY: readonly TimeOfDay[] = [
  'morning',
  'midday',
  'evening',
]

export const DAY_NAMES: Readonly<Record<Weekday, string>> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
}

export const TIME_NAMES: Readonly<Record<TimeOfDay, string>> = {
  morning: 'Morning',
  midday: 'Midday',
  evening: 'Evening',
}

// The API's bounds, in the athletes context's README.
export const FEWEST_HOURS = 0.5
export const MOST_HOURS = 40
const STEP = 0.5

/** What the form starts from before the Athlete has ever said. */
export const STARTING_AVAILABILITY: Availability = {
  hoursPerWeek: 6,
  preferredDays: [],
  doubleDays: [],
  gymAccess: false,
}

/** The Availability with `hours` more a week, or fewer when negative, kept within the API's bounds, as a what-if asks. */
export const withMoreHours = (
  availability: Availability,
  hours: number
): Availability => ({
  ...availability,
  hoursPerWeek: Math.min(
    MOST_HOURS,
    Math.max(FEWEST_HOURS, availability.hoursPerWeek + hours)
  ),
})

/** The form: an Availability being edited, and whether Save has been tried. */
export interface AvailabilityDraft {
  readonly availability: Availability
  readonly tried: boolean
}

export type AvailabilityEdit =
  | { readonly kind: 'hours'; readonly by: 1 | -1 }
  | { readonly kind: 'time'; readonly day: Weekday; readonly time: TimeOfDay }
  | { readonly kind: 'double'; readonly day: Weekday }
  | { readonly kind: 'gym'; readonly on: boolean }
  | { readonly kind: 'tried' }

const toggled = <T>(values: readonly T[], value: T): T[] =>
  values.includes(value)
    ? values.filter((each) => each !== value)
    : [...values, value]

// Hermes has no toSorted, so a copy is sorted in place.
const sorted = <T>(
  values: readonly T[],
  order: (a: T, b: T) => number
): T[] => {
  const copy = [...values]
  copy.sort(order)
  return copy
}

const byWeek = (a: Weekday, b: Weekday) =>
  WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)

const byClock = (a: TimeOfDay, b: TimeOfDay) =>
  TIMES_OF_DAY.indexOf(a) - TIMES_OF_DAY.indexOf(b)

/**
 * The next form after one tap. A day is preferred while it has a time of day,
 * and a double day only while it is preferred, so the form cannot make the
 * API's "day without time" or "double day not preferred" refusals.
 */
export const editAvailability = (
  { availability, tried }: AvailabilityDraft,
  edit: AvailabilityEdit
): AvailabilityDraft => {
  switch (edit.kind) {
    case 'hours': {
      const hours = availability.hoursPerWeek + edit.by * STEP
      if (hours < FEWEST_HOURS || hours > MOST_HOURS)
        return { availability, tried }
      return { availability: { ...availability, hoursPerWeek: hours }, tried }
    }
    case 'time': {
      const current = availability.preferredDays.find(
        ({ day }) => day === edit.day
      )
      const times = sorted(toggled(current?.times ?? [], edit.time), byClock)
      const others = availability.preferredDays.filter(
        ({ day }) => day !== edit.day
      )
      const preferredDays = sorted(
        times.length === 0 ? others : [...others, { day: edit.day, times }],
        (a, b) => byWeek(a.day, b.day)
      )
      const doubleDays =
        times.length === 0
          ? availability.doubleDays.filter((day) => day !== edit.day)
          : availability.doubleDays
      return {
        availability: { ...availability, preferredDays, doubleDays },
        tried,
      }
    }
    case 'double': {
      const preferred = availability.preferredDays.some(
        ({ day }) => day === edit.day
      )
      if (!preferred) return { availability, tried }
      return {
        availability: {
          ...availability,
          doubleDays: sorted(
            toggled(availability.doubleDays, edit.day),
            byWeek
          ),
        },
        tried,
      }
    }
    case 'gym':
      return { availability: { ...availability, gymAccess: edit.on }, tried }
  }
  return { availability, tried: true }
}

const hasRepeats = (values: readonly string[]): boolean =>
  new Set(values).size !== values.length

/** Why TrainWise would refuse this Availability, as the athletes context's rules say, or undefined. */
export const whyRefused = (
  availability: Availability
): AvailabilityRefusal | undefined => {
  const { hoursPerWeek, preferredDays, doubleDays } = availability
  if (
    !Number.isInteger(hoursPerWeek * 2) ||
    hoursPerWeek < FEWEST_HOURS ||
    hoursPerWeek > MOST_HOURS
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

/** What the form says when Save cannot go ahead; only a missing day can reach it. */
export const REFUSAL_WORDS: Readonly<Record<AvailabilityRefusal, string>> = {
  'hours out of range': `Choose between ${FEWEST_HOURS} and ${MOST_HOURS} hours a week.`,
  'no preferred day': 'Choose at least one day and a time of day on it.',
  'listed twice': 'A day or time is listed twice.',
  'day without time': 'Choose a time of day for each day you picked.',
  'double day not preferred': 'Two sessions only fit on a day you picked.',
}
