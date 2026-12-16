import type { ResultRange } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

import { weekOf } from './forecast'
import { daysBefore } from './season-plan'

/** The share of a Week's planned Training Load the Athlete did for it to be a Kept Week. */
export const KEPT_SHARE = 0.8

// As matching marks a day missed, so a Sunday-evening session whose watch syncs after midnight still counts.
const CLOSES_AFTER_MS = 4 * 60 * 60 * 1000

// UTC-12, where a day ends last: with no time zone, a Week closes only once it has ended everywhere.
const FURTHEST_WEST = 'Etc/GMT+12'

/**
 * Whether the Athlete kept one Week, judged once when it closed: the Training
 * Load the approved Season Plan held for it, as accepted Proposals changed
 * it, and the Training Load they did, both over the days the plan covered
 * and no Interruption took.
 */
export interface KeptWeek {
  /** The Week's Monday. */
  readonly weekOf: string
  readonly kept: boolean
  readonly plannedLoad: number
  readonly doneLoad: number
  /** Each Goal Event's latest Forecast of today when the Week was judged; absent from a judgement made before it was kept. */
  readonly forecasts?: readonly ForecastAtJudgement[] | null
}

/** A Goal Event's range of today, null with nothing to forecast from. */
export interface ForecastAtJudgement {
  readonly goalEventId: string
  readonly today: ResultRange | null
}

/** One day of a Week as judging reads it. */
export interface DayJudged {
  readonly date: string
  readonly plannedLoad: number
  readonly doneLoad: number
  readonly interrupted: boolean
}

/** The share of the planned Training Load done, or null when nothing was planned; never sent outside TrainWise. */
export const shareDone = ({ plannedLoad, doneLoad }: KeptWeek): number | null =>
  plannedLoad > 0 ? doneLoad / plannedLoad : null

/**
 * Judges one Week from its days. A day inside an Interruption counts as
 * kept, as a rest day does, so neither its plan nor what was done on it
 * counts, and a Week with nothing left planned is kept. Only the floor
 * counts: a Week done far over plan is kept too.
 */
export const judgeWeek = (
  monday: string,
  days: readonly DayJudged[]
): KeptWeek => {
  const counted = days.filter(({ interrupted }) => !interrupted)
  const plannedLoad = counted.reduce((sum, day) => sum + day.plannedLoad, 0)
  const doneLoad = counted.reduce((sum, day) => sum + day.doneLoad, 0)
  return {
    weekOf: monday,
    kept: plannedLoad <= 0 || doneLoad >= KEPT_SHARE * plannedLoad,
    plannedLoad,
    doneLoad,
  }
}

/** The Sunday of the last Week closed at `now`: closed at 04:00 on the Monday after it, where the Athlete is. */
export const lastSundayClosed = (now: Date, timeZone: string | null): string =>
  daysBefore(
    weekOf(
      dayIn(
        new Date(now.getTime() - CLOSES_AFTER_MS),
        timeZone ?? FURTHEST_WEST
      )
    ),
    1
  )
