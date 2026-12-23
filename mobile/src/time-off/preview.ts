import type {
  InterruptionType,
  Restriction,
  StillPossibleSport,
} from '@repo/contracts'

import { formatDayOfYear, formatDays } from '@/format/format'

import { dateOf, isMedical } from './rules'

/** The Training Engine's approved rules for each Restriction: what may still be done, and for how long a day. */
export const LIMIT_RULES: Readonly<
  Record<
    Restriction,
    {
      readonly sports: readonly ('running' | 'cycling')[]
      readonly easyOnly: boolean
      readonly minutesPerDay: number | undefined
    }
  >
> = {
  'no-training': { sports: [], easyOnly: true, minutesPerDay: undefined },
  'no-running': { sports: ['cycling'], easyOnly: true, minutesPerDay: 45 },
  'easy-cycling-only': {
    sports: ['cycling'],
    easyOnly: true,
    minutesPerDay: 45,
  },
  'easy-only': {
    sports: ['running', 'cycling'],
    easyOnly: true,
    minutesPerDay: undefined,
  },
}

const EASY_DAYS_AFTER_MEDICAL = 7
const EASY_DAYS_AFTER_BREAK = 3
/** A holiday, travel or eased busy period shorter than this goes straight back to the plan. */
const SHORTEST_BREAK_EASED = 3

/** Time off this long, in days, comes back in two easy steps: each as long as the time off after an illness, injury or surgery, and half as long otherwise. */
const STEPPED_BREAK = [6, 28] as const

export interface TimeOffShape {
  readonly type: InterruptionType
  readonly startsOn: string
  readonly endsOn: string | null
  readonly restriction: Restriction | null
  readonly easeBack: boolean
  readonly stillPossible: readonly StillPossibleSport[]
}

const DAY_MS = 24 * 60 * 60 * 1000

const daysLong = (startsOn: string, endsOn: string) =>
  Math.round((dateOf(endsOn).getTime() - dateOf(startsOn).getTime()) / DAY_MS) +
  1

/** How many days back are easy once this time off ends, by the Training Engine's approved rules. */
export const easyDaysBack = (timeOff: TimeOffShape): number => {
  const { type, startsOn, endsOn, easeBack, stillPossible } = timeOff
  const length = endsOn === null ? 0 : daysLong(startsOn, endsOn)
  const stepped = length >= STEPPED_BREAK[0] && length <= STEPPED_BREAK[1]
  if (isMedical(type))
    return Math.max(EASY_DAYS_AFTER_MEDICAL, stepped ? 2 * length : 0)
  // Training went on through it, so there is nothing to ease back from.
  if (stillPossible.length > 0) return 0
  const eased = type === 'holiday' || type === 'travel' || easeBack
  if (!eased || endsOn === null) return 0
  if (stepped) return 2 * Math.ceil(length / 2)
  return length >= SHORTEST_BREAK_EASED ? EASY_DAYS_AFTER_BREAK : 0
}

const when = (startsOn: string, endsOn: string | null, today: Date) => {
  const from = dateOf(startsOn)
  if (endsOn === null)
    return `from ${formatDayOfYear(from, today)} until you're cleared`
  if (endsOn === startsOn) return `on ${formatDayOfYear(from, today)}`
  return `from ${formatDays(from, dateOf(endsOn), today)}`
}

const limitWords = (restriction: Restriction, span: string): string => {
  const cap = LIMIT_RULES[restriction].minutesPerDay
  switch (restriction) {
    case 'no-training':
      return `No training ${span}.`
    case 'no-running':
      return `No running ${span}. Easy cycling only, up to ${cap} minutes a day.`
    case 'easy-cycling-only':
      return `Only easy cycling ${span}, up to ${cap} minutes a day.`
  }
  return `Only easy running or cycling ${span}.`
}

const SPORT_WORDS: Readonly<Record<StillPossibleSport, string>> = {
  running: 'running',
  cycling: 'cycling',
}

const SESSION_WORDS: Readonly<Record<StillPossibleSport, string>> = {
  running: 'runs',
  cycling: 'rides',
}

const listed = (words: readonly string[]) =>
  words.length < 2
    ? words.join('')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`

/** The Sports Still Possible, and the Athlete's own Sports that time off leaves out, by the Training Engine's rules. */
const stillWords = (
  timeOff: TimeOffShape,
  span: string,
  own: readonly StillPossibleSport[]
): string[] => {
  const kept = listed(timeOff.stillPossible.map((sport) => SPORT_WORDS[sport]))
  const left = own.filter((sport) => !timeOff.stillPossible.includes(sport))
  // Away from home a day holds one session; gear out of use leaves the Athlete's days as they are.
  const perDay = timeOff.type === 'gear' ? '' : ', one session a day,'
  return [
    `Only ${kept}${perDay} ${span}.`,
    ...(left.length === 0
      ? []
      : [
          `Your ${listed(left.map((sport) => SESSION_WORDS[sport]))} are left out, and ${kept} grows at most 10% over your busiest recent week.`,
        ]),
  ]
}

/**
 * What the plan will do with this time off, in plain words, by the rules in
 * backend/domain/engine/README.md, which LIMIT_RULES and easyDaysBack hold:
 * time off with no Restriction, or until cleared, plans nothing at all, a
 * Restriction is never broken, nothing missed is made up afterwards, and the
 * first days back are easy.
 */
export const previewOf = (
  timeOff: TimeOffShape,
  today: Date,
  /** The Athlete's own running and cycling, which Sports Still Possible may leave out. */
  own: readonly StillPossibleSport[] = []
): string[] => {
  const { startsOn, endsOn, restriction, stillPossible } = timeOff
  const span = when(startsOn, endsOn, today)
  const easy = easyDaysBack(timeOff)
  return [
    ...(stillPossible.length > 0 && endsOn !== null
      ? stillWords(timeOff, span, own)
      : [
          restriction === null || endsOn === null
            ? `No training ${span}.`
            : limitWords(restriction, span),
        ]),
    'Nothing you miss is made up afterwards.',
    ...(easy > 0 ? [`Your first ${easy} days back are easy.`] : []),
  ]
}
