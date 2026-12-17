import type { ForecastWeek, ResultRange } from '@repo/contracts'

import { clockFor, formatTime, historyWeeks } from '@/forecast/describe'

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** The card on top of Progress: the month so far, then its clearest good news, a line each. */
export interface Headline {
  readonly when: string
  readonly facts: readonly string[]
}

interface PlannedWorkout {
  readonly id?: string
  readonly date: string
  readonly kind: string
}

/**
 * The Workouts of this month so far and how many are done: every day
 * before today, and today's only once done, so a Workout still ahead today
 * never counts against the athlete. A Goal Event's own day is a race, not a Workout.
 */
export const workoutsThisMonth = (
  workouts: readonly PlannedWorkout[],
  done: ReadonlySet<string>,
  today: string
): { readonly planned: number; readonly done: number } => {
  const start = `${today.slice(0, 8)}01`
  const counted = workouts.flatMap(({ id, date, kind }) =>
    id !== undefined &&
    kind !== 'goal-event' &&
    date >= start &&
    (date < today || (date === today && done.has(id)))
      ? [id]
      : []
  )
  return {
    planned: counted.length,
    done: counted.filter((id) => done.has(id)).length,
  }
}

/** The next Goal Event's Forecast: its range on the day now, and its weekly history. */
interface ForecastFacts {
  readonly onTheDay: ResultRange | null
  readonly history: readonly ForecastWeek[]
}

/*
 * How the likely time on the day moved since the last Forecast worked out
 * before this month, by its day rather than its week, as the engine judges a Phase: a move counts only when each likely
 * time falls outside the other's range. A slower one says nothing.
 */
const forecastFact = (
  forecast: ForecastFacts | undefined,
  today: string
): { readonly fact: string; readonly held: boolean } | undefined => {
  const now = forecast?.onTheDay ?? null
  if (forecast === undefined || now === null) return undefined
  const start = `${today.slice(0, 8)}01`
  const before = historyWeeks(forecast.history)
    .filter(({ day }) => day < start)
    .at(-1)?.onTheDay
  if (before === undefined) return undefined
  const clock = clockFor([now.fastestSeconds, now.slowestSeconds])
  const likely = formatTime(now.likelySeconds, clock)
  if (
    now.likelySeconds < before.fastestSeconds &&
    before.likelySeconds > now.slowestSeconds
  )
    return { fact: `Forecast down to about ${likely}`, held: false }
  if (
    now.likelySeconds > before.slowestSeconds &&
    before.likelySeconds < now.fastestSeconds
  )
    return undefined
  return { fact: `Forecast held at about ${likely}`, held: true }
}

/**
 * The month's clearest good news, from rules rather than the Coach: the
 * Forecast that came down, or held when nothing improved, then a Threshold
 * that got better, then the Workouts done. Never what got worse; none when there is no good news to tell.
 */
export const headlineOf = ({
  today,
  forecast,
  threshold,
  workouts,
}: {
  readonly today: string
  readonly forecast: ForecastFacts | undefined
  /** Such as "Threshold pace to 4:32 /km", when it got better this month. */
  readonly threshold?: string
  readonly workouts: { readonly planned: number; readonly done: number }
}): Headline | undefined => {
  const month = MONTHS[Number(today.slice(5, 7)) - 1] ?? ''
  const moved = forecastFact(forecast, today)
  const facts = [
    moved?.held === true && threshold !== undefined ? undefined : moved?.fact,
    threshold,
    workouts.done === 0
      ? undefined
      : `${workouts.done} of ${workouts.planned} ${workouts.planned === 1 ? 'Workout' : 'Workouts'} done`,
  ].filter((fact) => fact !== undefined)
  if (facts.length === 0) return undefined
  return { when: `${month} so far`, facts }
}
