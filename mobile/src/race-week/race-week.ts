import {
  type PainArea,
  painEasings,
  type PainReport,
  type RaceWeek,
  Restriction,
  strictness,
} from '@repo/contracts'

import { CHEST_URGENT, REST_UNTIL_SEEN } from '@/pain/advice'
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

/** The phone's own say over a Race Week, its unsent changes included. */
export interface OnThePhone {
  readonly events: readonly { readonly id: string; readonly date: string }[]
  /** Time off, which the phone keeps apart from pain. */
  readonly timeOff: readonly {
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
}

/**
 * Whether a Race Week shows today: it runs, the Goal Event on the phone is
 * still there on the same day, and no time off covers it, as the engine
 * shows none then. So a change made offline hides it at once.
 */
export const showsToday = (
  week: Pick<RaceWeek, 'goalEventId' | 'date'>,
  { events, timeOff }: OnThePhone,
  today: string
): boolean =>
  runsToday(week.date, today) &&
  events.some(
    ({ id, date }) => id === week.goalEventId && date === week.date
  ) &&
  !timeOff.some(
    ({ startsOn, endsOn }) =>
      startsOn <= week.date && (endsOn === null || week.date <= endsOn)
  )

export interface HomeRaceWeek {
  readonly goalEventId: string
  readonly name: string
  readonly countdown: string
}

/** The soonest Race Week running today, as Home leads to it, or undefined outside one. */
export const homeRaceWeek = (
  weeks: readonly Pick<RaceWeek, 'goalEventId' | 'date'>[],
  phone: {
    readonly events: readonly {
      readonly id: string
      readonly name: string
      readonly date: string
    }[]
    readonly timeOff: OnThePhone['timeOff']
  },
  today: string
): HomeRaceWeek | undefined => {
  // Hermes has no toSorted, so the soonest is picked rather than sorted.
  const soonest = weeks
    .filter((week) => showsToday(week, phone, today))
    .reduce<(typeof weeks)[number] | undefined>(
      (best, week) =>
        best === undefined || week.date < best.date ? week : best,
      undefined
    )
  if (soonest === undefined) return undefined
  return {
    goalEventId: soonest.goalEventId,
    name:
      phone.events.find(({ id }) => id === soonest.goalEventId)?.name ??
      'Goal event',
    countdown: countdown(daysToGo(soonest.date, today)),
  }
}

export type RaceConfirm = NonNullable<RaceWeek['confirm']>

// A word this build does not know ranks strictest, so a stricter Restriction added later always asks again.
const rank = (restriction: string | null): number => {
  if (restriction === null) return -1
  const known = Restriction.safeParse(restriction)
  return known.success ? strictness(known.data) : Number.POSITIVE_INFINITY
}

const asks = (a: RaceConfirm, b: RaceConfirm): boolean =>
  rank(a.restriction) !== rank(b.restriction)
    ? rank(a.restriction) > rank(b.restriction)
    : a.reportedOn !== b.reportedOn
      ? a.reportedOn > b.reportedOn
      : a.pain > b.pain

/**
 * The pain that asks whether the Athlete still races: the Update's, or one
 * reported on this phone since whose Restriction covers the day, the
 * strictest and then the newest, as the engine picks. So pain told with no
 * signal hides pacing at once. A report not yet sent is dated by the phone's
 * day, which may differ from the Athlete's time zone near midnight, so it
 * covers a day more at each end.
 */
export const raceConfirm = (
  given: RaceConfirm | null,
  reports: readonly PainReport[],
  unsent: ReadonlySet<string>,
  date: string
): RaceConfirm | null =>
  painEasings(reports)
    .filter(({ pain, from, until }) => {
      const slack = unsent.has(pain) ? 1 : 0
      return daysToGo(from, date) <= slack && daysToGo(date, until) <= slack
    })
    .map(({ pain, from, restriction }): RaceConfirm => ({
      pain,
      reportedOn: from,
      restriction,
    }))
    .reduce<RaceConfirm | null>(
      (best, each) => (best === null || asks(each, best) ? each : best),
      given
    )

/**
 * What the Athlete answered for this pain, as long as its Restriction is no
 * stricter than when they answered, so worse pain asks again.
 */
export const answerFor = (
  answers: readonly {
    readonly goalEventId: string
    readonly painReportId: string
    readonly restriction: string | null
    readonly answer: RaceAnswer
  }[],
  goalEventId: string,
  confirm: RaceConfirm | null
): RaceAnswer | undefined =>
  confirm === null
    ? undefined
    : answers.find(
        (each) =>
          each.goalEventId === goalEventId &&
          each.painReportId === confirm.pain &&
          rank(each.restriction) >= rank(confirm.restriction)
      )?.answer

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

/**
 * What to do before racing with pain, in the pain sheet's words: rest until
 * seen when it rules training out, and for the chest, the emergency line
 * alone, never a physiotherapist.
 */
export const painAdvice = (
  confirm: RaceConfirm,
  area: PainArea | undefined
): { readonly urgent: string | undefined; readonly advice: string } => {
  const worse = 'Racing with pain may make it worse.'
  if (area === 'chest') return { urgent: CHEST_URGENT, advice: worse }
  if (confirm.restriction === 'no-training')
    return { urgent: undefined, advice: `${worse} ${REST_UNTIL_SEEN}.` }
  return {
    urgent: undefined,
    advice: `${worse} If it is no better, see a doctor or physiotherapist before you race.`,
  }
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
