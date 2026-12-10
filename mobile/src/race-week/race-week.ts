import type { RaceWeek } from '@repo/contracts'

import { dateOf } from '@/time-off/rules'

import type { RaceAnswer } from './rows'

/** The days before a Goal Event its Race Week starts. */
export const RACE_WEEK_DAYS = 7

// Calendar days, counted in UTC from each local date, so a clock change never makes a day 23 or 25 hours.
const DAY_MS = 86_400_000
const utcDay = (day: string) => {
  const at = dateOf(day)
  return Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
}

/**
 * Days from `today` to the Goal Event, both YYYY-MM-DD, counted on the phone
 * rather than taken from the Update, since a Race Week shows on later days
 * with no signal.
 */
export const daysToGo = (date: string, today: string): number =>
  Math.round((utcDay(date) - utcDay(today)) / DAY_MS)

/** Whether a Race Week runs today: from 7 days before its day to the day itself. */
export const runsToday = (date: string, today: string): boolean => {
  const days = daysToGo(date, today)
  return days >= 0 && days <= RACE_WEEK_DAYS
}

/** "Race day", "1 day to go" or "4 days to go". */
export const countdown = (days: number): string => {
  if (days === 0) return 'Race day'
  if (days === 1) return '1 day to go'
  return `${days} days to go`
}

export interface HomeRaceWeek {
  readonly goalEventId: string
  readonly name: string
  readonly countdown: string
}

/** The soonest Race Week running today, as Home leads to it, or undefined outside one. */
export const homeRaceWeek = (
  weeks: readonly Pick<RaceWeek, 'goalEventId' | 'date'>[],
  names: ReadonlyMap<string, string>,
  today: string
): HomeRaceWeek | undefined => {
  // Hermes has no toSorted, so the soonest is picked rather than sorted.
  const soonest = weeks
    .filter(({ date }) => runsToday(date, today))
    .reduce<(typeof weeks)[number] | undefined>(
      (best, week) =>
        best === undefined || week.date < best.date ? week : best,
      undefined
    )
  if (soonest === undefined) return undefined
  return {
    goalEventId: soonest.goalEventId,
    name: names.get(soonest.goalEventId) ?? 'Goal event',
    countdown: countdown(daysToGo(soonest.date, today)),
  }
}

/**
 * What the pacing part shows: the plan, the question whether the Athlete
 * still races under pain, or what they answered when they do not.
 */
export type PacingGate = 'show' | 'ask' | 'not-racing'

export const pacingGate = (
  confirm: RaceWeek['confirm'],
  answer: RaceAnswer | undefined
): PacingGate => {
  if (confirm == null) return 'show'
  if (answer === undefined) return 'ask'
  return answer === 'racing' ? 'show' : 'not-racing'
}

/**
 * The Pacing Plans to show: none until the Athlete says they still race
 * under pain, and then never the stretch Target's, so nothing pushes them
 * towards a faster time.
 */
export const shownPacing = (
  pacing: RaceWeek['pacing'],
  confirm: RaceWeek['confirm'],
  answer: RaceAnswer | undefined
): RaceWeek['pacing'] => {
  if (pacingGate(confirm, answer) !== 'show') return []
  return confirm == null
    ? pacing
    : pacing.filter(({ target }) => target !== 'stretch')
}

const RESTRICTION_WORDS: Readonly<Record<string, string>> = {
  'no-training': 'it rules out training',
  'no-running': 'it rules out running',
  'easy-only': 'it keeps training easy',
  'easy-cycling-only': 'it allows only easy cycling',
}

/** "You told TrainWise your knee hurts, on Thursday 10 December, and it rules out running." */
export const painLine = (
  confirm: NonNullable<RaceWeek['confirm']>,
  area: string | undefined,
  reportedOn: string
): string => {
  const what =
    area === undefined
      ? 'You told TrainWise something hurts'
      : `You told TrainWise your ${area} hurts`
  const limits =
    confirm.restriction === null
      ? undefined
      : RESTRICTION_WORDS[confirm.restriction]
  return limits === undefined
    ? `${what}, on ${reportedOn}.`
    : `${what}, on ${reportedOn}, and ${limits}.`
}

/** The Taper's Workouts still ahead: from today to the day before the Goal Event, in the plan's order. */
export const taperLeft = <T extends { readonly date: string }>(
  workouts: readonly T[],
  raceDay: string,
  today: string
): T[] => workouts.filter(({ date }) => date >= today && date < raceDay)
