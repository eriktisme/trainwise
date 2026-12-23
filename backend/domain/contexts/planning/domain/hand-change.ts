import type { Violation } from '@/domain/engine'

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const weekdayOf = (date: string): string =>
  WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? date

// The same words the phone and the docs give each rule, so a change put back names it the way the day it was refused did.
const RULE_WORDS: Readonly<Record<Violation['code'], (day: string) => string>> =
  {
    'too-many-on-day': (day) =>
      `${weekdayOf(day)} already has as much as one day takes.`,
    'hard-days-together': () =>
      'No hard session right next to another hard or long day.',
    'rest-day': (day) => `${weekdayOf(day)} is one of your rest days.`,
    interruption: (day) => `${weekdayOf(day)} is during your time off.`,
    restriction: (day) =>
      `${weekdayOf(day)} falls in time off that limits what you train.`,
    'easy-restart': () => 'Your first days back after time off stay easy.',
    'no-gym': () => 'You have no gym for this strength session.',
    'load-limit': () => 'Your week would build load faster than we plan for.',
    hours: () => 'Your week would run past the hours you have.',
    'run-length': () =>
      'That run would be too big a step up from your longest run in the 30 days before it.',
  }

/**
 * Why a change made by hand was put back, naming the first rule the plan as
 * it is now would break, for Home's "A change was not saved".
 */
export const whyPutBack = (violations: readonly Violation[]): string => {
  const [first] = violations
  return first === undefined
    ? 'That change no longer fits your plan, so it was put back.'
    : `Your plan changed since, so this change was put back. ${RULE_WORDS[first.code](first.date)}`
}

/** The reason param that marks a Proposal the Athlete made by hand, applied at once with no Accept step. */
export const BY_HAND = { by: 'athlete' } as const

/** Whether the Proposal's reasons mark it as a change the Athlete made by hand. */
export const isByHand = (
  reasons: readonly { readonly params: Readonly<Record<string, unknown>> }[]
): boolean => reasons.some(({ params }) => params.by === BY_HAND.by)
