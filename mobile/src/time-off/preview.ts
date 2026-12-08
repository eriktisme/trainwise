import type { InterruptionType, Restriction } from '@repo/contracts'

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

export interface TimeOffShape {
  readonly type: InterruptionType
  readonly startsOn: string
  readonly endsOn: string | null
  readonly restriction: Restriction | null
  readonly easeBack: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

const daysLong = (startsOn: string, endsOn: string) =>
  Math.round((dateOf(endsOn).getTime() - dateOf(startsOn).getTime()) / DAY_MS) +
  1

/** How many days back are easy once this time off ends, by the Training Engine's approved rules. */
export const easyDaysBack = (timeOff: TimeOffShape): number => {
  const { type, startsOn, endsOn, easeBack } = timeOff
  if (isMedical(type)) return EASY_DAYS_AFTER_MEDICAL
  const eased = type === 'holiday' || type === 'travel' || easeBack
  if (!eased || endsOn === null) return 0
  return daysLong(startsOn, endsOn) >= SHORTEST_BREAK_EASED
    ? EASY_DAYS_AFTER_BREAK
    : 0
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

/**
 * What the plan will do with this time off, in plain words, by the rules in
 * backend/domain/engine/README.md, which LIMIT_RULES and easyDaysBack hold:
 * time off with no Restriction, or until cleared, plans nothing at all, a
 * Restriction is never broken, nothing missed is made up afterwards, and the
 * first days back are easy.
 */
export const previewOf = (timeOff: TimeOffShape, today: Date): string[] => {
  const { startsOn, endsOn, restriction } = timeOff
  const span = when(startsOn, endsOn, today)
  const easy = easyDaysBack(timeOff)
  return [
    restriction === null || endsOn === null
      ? `No training ${span}.`
      : limitWords(restriction, span),
    'Nothing you miss is made up afterwards.',
    ...(easy > 0 ? [`Your first ${easy} days back are easy.`] : []),
  ]
}
