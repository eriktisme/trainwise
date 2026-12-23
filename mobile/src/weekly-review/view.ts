import type { PlannedPhase, PlannedWorkout, Sport } from '@repo/contracts'

import { formatDays, formatDuration, keepTogether } from '@/format/format'
import { addDays, dateOf } from '@/plan/days'
import { PHASE_NAMES } from '@/plan/season'
import { workoutTitle } from '@/plan/workout'
import type { IconName } from '@/ui/icon'

import type { WeeklyReviewRow } from './rows'

/** The share of a Week's planned Training Load that keeps it, as `GLOSSARY.md` defines a Kept Week. */
export const KEPT_SHARE = 0.8

/** How the Week went, which sets the mark beside the verdict. */
export type Verdict = 'kept' | 'not-kept'

export interface ForecastLine {
  readonly goalEventId: string
  readonly name: string
  readonly icon: IconName
  /** "Your range today moved faster." */
  readonly words: string
}

export interface AheadWorkout {
  readonly sport: Sport
  /** "Easy run · 45 min". */
  readonly what: string
}

export interface AheadDay {
  readonly day: string
  /** "Mon". */
  readonly weekday: string
  /** "Monday". */
  readonly longWeekday: string
  /** Empty on a rest day, and on a day the Season Plan does not cover. */
  readonly workouts: readonly AheadWorkout[]
  /** Whether the Season Plan covers the day, so a day before it starts never reads as rest. */
  readonly planned: boolean
  readonly hardest: boolean
  /** A waiting Proposal changes it. */
  readonly changes: boolean
}

export interface WeeklyReviewView {
  readonly id: string
  /** "7 to 13 December", the Week judged. */
  readonly span: string
  readonly verdict: Verdict
  /** "You kept last week". */
  readonly title: string
  /** The one sentence under it. */
  readonly detail: string
  /** The Training Load done against planned, over the days no time off took; undefined when nothing was planned on them. */
  readonly load:
    | {
        readonly done: number
        readonly planned: number
        /** Done over planned, at most 1, for the bar. */
        readonly fill: number
      }
    | undefined
  /** "Build Phase" and "3 of 4 Build Weeks kept so far, this one included.", or undefined outside every Phase. */
  readonly phase: { readonly title: string; readonly words: string } | undefined
  readonly forecasts: readonly ForecastLine[]
  /** "14 to 20 December", the Week just begun. */
  readonly aheadSpan: string
  /** The Week just begun, Monday first, or empty when the phone holds no plan for it. */
  readonly ahead: readonly AheadDay[]
}

export interface WeeklyReviewInputs {
  readonly review: WeeklyReviewRow
  /** The Athlete's today, YYYY-MM-DD. */
  readonly today: string
  readonly timeOff: readonly {
    readonly startsOn: string
    readonly endsOn: string | null
  }[]
  readonly goalEventName: (id: string) => string | undefined
  /** The current Season Plan, or undefined without one. */
  readonly plan:
    | { readonly startsOn: string; readonly phases: readonly PlannedPhase[] }
    | undefined
  /** The days each waiting Proposal the review names changes. */
  readonly changedDays: ReadonlySet<string>
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
const LONG_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const

const FORECAST_WORDS: Readonly<
  Record<string, { readonly icon: IconName; readonly words: string }>
> = {
  improved: { icon: 'arrow-up', words: 'Your range today moved faster.' },
  held: { icon: 'dash', words: 'Your range today held.' },
  slipped: { icon: 'arrow-down', words: 'Your range today slipped.' },
}

// Missed sessions are moved only to later days of their own Week, so none reaches the next.
const NOTHING_CARRIES = 'Nothing carries over, so there is nothing to make up.'

const spanOf = (monday: string, today: string): string =>
  formatDays(dateOf(monday), dateOf(addDays(monday, 6)), dateOf(today))

const daysOff = (
  weekOf: string,
  timeOff: WeeklyReviewInputs['timeOff']
): number =>
  WEEKDAYS.filter((_, at) => {
    const day = addDays(weekOf, at)
    return timeOff.some(
      ({ startsOn, endsOn }) =>
        startsOn <= day && (endsOn === null || day <= endsOn)
    )
  }).length

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

// The verdict and its sentence: kept or not, said plainly and never as blame.
const verdictOf = (
  { kept, plannedLoad, doneLoad }: WeeklyReviewRow,
  off: number
): Pick<WeeklyReviewView, 'verdict' | 'title' | 'detail'> => {
  const percent =
    plannedLoad > 0 ? Math.round((doneLoad / plannedLoad) * 100) : 0
  const share = `${percent}% of the Training Load planned`
  const offLine =
    off === 7
      ? 'Days of time off count as kept.'
      : plannedLoad > 0
        ? `Days of time off count as kept. On the other ${7 - off} you did ${percent}% of the plan.`
        : 'Days of time off count as kept, and nothing was planned on the others.'
  if (!kept)
    return {
      verdict: 'not-kept',
      title: 'Last week was lighter than planned',
      detail:
        off === 0
          ? `You did ${share}. ${NOTHING_CARRIES}`
          : `${offLine} ${NOTHING_CARRIES}`,
    }
  if (off > 0)
    return {
      verdict: 'kept',
      title:
        off === 7
          ? 'Kept, with time off all week'
          : `Kept, with ${plural(off, 'day', 'days')} of time off`,
      detail: offLine,
    }
  return {
    verdict: 'kept',
    title: 'You kept last week',
    detail:
      plannedLoad > 0
        ? `You did ${share}, changes you accepted included.`
        : 'Nothing was planned, so it counts as kept.',
  }
}

const aheadWhat = (
  workout: PlannedWorkout,
  goalEventName: WeeklyReviewInputs['goalEventName']
): string => {
  const name =
    workout.goalEventId === null
      ? undefined
      : goalEventName(workout.goalEventId)
  const title = workoutTitle(workout, name)
  return keepTogether(
    workout.minutes === null || workout.kind === 'goal-event'
      ? title
      : `${title} · ${formatDuration(workout.minutes * 60)}`
  )
}

const aheadOf = (
  { review, plan, goalEventName, changedDays }: WeeklyReviewInputs,
  monday: string
): AheadDay[] => {
  if (plan === undefined) return []
  const workouts = plan.phases.flatMap(({ weeks }) =>
    weeks.flatMap((week) => week.workouts)
  )
  const endsOn = plan.phases.at(-1)?.endsOn ?? plan.startsOn
  return WEEKDAYS.map((weekday, at) => {
    const day = addDays(monday, at)
    return {
      day,
      weekday,
      longWeekday: LONG_WEEKDAYS[at] ?? weekday,
      workouts: workouts
        .filter((workout) => workout.date === day)
        .map((workout) => ({
          sport: workout.sport,
          what: aheadWhat(workout, goalEventName),
        })),
      planned: plan.startsOn <= day && day <= endsOn,
      hardest: review.ahead.hardestDay === day,
      changes: changedDays.has(day),
    }
  })
}

/**
 * The Weekly Review in words: the Week judged, with its verdict, Training
 * Load, Phase and Forecasts, then the Week just begun day by day. Days of
 * time off are counted from the Athlete's time off on the phone, since they
 * count as kept and the Training Load leaves them out.
 */
export const weeklyReviewView = (
  inputs: WeeklyReviewInputs
): WeeklyReviewView => {
  const { review, today, timeOff, goalEventName } = inputs
  const off = daysOff(review.weekOf, timeOff)
  const { plannedLoad, doneLoad, phase } = review
  const phaseName =
    phase === null ? undefined : (PHASE_NAMES[phase.kind] ?? undefined)
  return {
    id: review.id,
    span: spanOf(review.weekOf, today),
    ...verdictOf(review, off),
    load:
      plannedLoad > 0
        ? {
            done: doneLoad,
            planned: plannedLoad,
            fill: Math.min(doneLoad / plannedLoad, 1),
          }
        : undefined,
    // A Phase this build has no name for is left out, rather than named in the engine's own word.
    phase:
      phase === null || phaseName === undefined
        ? undefined
        : {
            title: `${phaseName} Phase`,
            words: `${phase.kept} of ${plural(phase.judged, `${phaseName} Week`, `${phaseName} Weeks`)} kept so far, this one included.`,
          },
    forecasts: review.forecasts.flatMap(({ goalEventId, today: move }) => {
      const words = move === null ? undefined : FORECAST_WORDS[move]
      const name = goalEventName(goalEventId)
      return words === undefined || name === undefined
        ? []
        : [{ goalEventId, name, ...words }]
    }),
    aheadSpan: spanOf(review.ahead.weekOf, today),
    ahead: aheadOf(inputs, review.ahead.weekOf),
  }
}

/** Whether the review is of the Week before the one holding today, so Home offers it and Monday's Notification may tell of it. */
export const isCurrent = (review: WeeklyReviewRow, today: string): boolean =>
  review.ahead.weekOf <= today && today <= addDays(review.ahead.weekOf, 6)

/** Whether Home offers the review: while it is current and until the Athlete first opens it. */
export const offeredOnHome = (
  review: WeeklyReviewRow,
  today: string
): boolean => review.openedAt === null && isCurrent(review, today)

/** "Looks back on 7 to 13 December", on the two Weeks the review is about: the one judged and the one it looks ahead to; undefined on any other. */
export const reviewedDays = (
  review: WeeklyReviewRow | undefined,
  monday: string,
  today: string
): string | undefined =>
  review === undefined ||
  (monday !== review.weekOf && monday !== review.ahead.weekOf)
    ? undefined
    : `Looks back on ${spanOf(review.weekOf, today)}`
