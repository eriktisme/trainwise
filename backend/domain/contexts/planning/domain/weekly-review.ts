import { v5 as uuidv5 } from 'uuid'

import type { PlannedDay } from '@/domain/contexts/training'
import type { Phase, PhaseKind, ResultRange } from '@/domain/engine'

import { weekOf } from './forecast'
import type { KeptWeek } from './kept-week'
import { type ForecastMove, forecastMoveOf } from './phase-forecast'
import { daysBefore } from './season-plan'

// Fixed, so a Week always names the same Weekly Review and the phone notifies of it once.
const WEEKLY_REVIEW_NAMESPACE = '3c8e5f1a-7b2d-4c9e-a6f0-2d4b8e1c7a93'

/**
 * The Weekly Review, as `GLOSSARY.md` defines it, as far as planning holds
 * it: the Week judged with its Phase's count, how it moved each Forecast
 * of today, and the Week just begun with the Proposals that would change it.
 */
export interface WeeklyReview {
  readonly id: string
  readonly week: KeptWeek
  /** The Phase holding the Week, and how many of its Weeks judged so far were kept; null outside every Phase. */
  readonly phase: {
    readonly kind: PhaseKind
    readonly kept: number
    readonly judged: number
  } | null
  /** Null for a Goal Event without a range of today at both ends of the Week. The range on the day is left out: it already assumes the plan is followed, so it mostly reads held. */
  readonly forecasts: readonly {
    readonly goalEventId: string
    readonly today: ForecastMove | null
  }[]
  readonly ahead: {
    readonly weekOf: string
    readonly workoutIds: readonly string[]
    /** The day with the most planned Training Load, the first of equals; null with none planned. */
    readonly hardestDay: string | null
    readonly proposalIds: readonly string[]
  }
}

export interface WeeklyReviewInput {
  readonly athleteId: string
  readonly today: string
  /** Every Week judged, oldest first. */
  readonly judged: readonly KeptWeek[]
  readonly phases: readonly Phase[]
  /** Each Goal Event's Forecast as it stood at the end of each week. */
  readonly forecasts: readonly {
    readonly goalEventId: string
    readonly history: readonly {
      readonly weekOf: string
      readonly today: ResultRange | null
    }[]
  }[]
  /** The days of the Week holding `today` the current Season Plan covers. */
  readonly ahead: readonly PlannedDay[]
  /** The Proposals waiting, each with the days it changes. */
  readonly waiting: readonly {
    readonly id: string
    readonly days: readonly string[]
  }[]
}

const loadOn = ({ workouts }: PlannedDay): number =>
  workouts.reduce((sum, { trainingLoad }) => sum + (trainingLoad ?? 0), 0)

const hardestOf = (days: readonly PlannedDay[]): string | null =>
  days.reduce<PlannedDay | null>(
    (hardest, day) =>
      loadOn(day) > (hardest === null ? 0 : loadOn(hardest)) ? day : hardest,
    null
  )?.date ?? null

/**
 * The Weekly Review of the Week before the one holding `today`, once it
 * has been judged; null before then, as early on Monday, or when no plan
 * covered it. Each Forecast's move compares how it stood when the Week was
 * judged with the end of the Week before, by the cautious held rule.
 */
export const weeklyReviewOf = ({
  athleteId,
  today,
  judged,
  phases,
  forecasts,
  ahead,
  waiting,
}: WeeklyReviewInput): WeeklyReview | null => {
  const monday = weekOf(today)
  const week = judged.at(-1)
  if (week?.weekOf !== daysBefore(monday, 7)) return null
  const phase = phases.find(
    ({ startsOn, endsOn }) =>
      startsOn <= daysBefore(week.weekOf, -6) && week.weekOf <= endsOn
  )
  const inPhase =
    phase === undefined
      ? []
      : judged.filter(
          ({ weekOf: judgedOf }) => judgedOf >= weekOf(phase.startsOn)
        )
  const sunday = daysBefore(monday, -6)
  return {
    id: uuidv5(`${athleteId}:${week.weekOf}`, WEEKLY_REVIEW_NAMESPACE),
    week,
    phase:
      phase === undefined
        ? null
        : {
            kind: phase.kind,
            kept: inPhase.filter(({ kept }) => kept).length,
            judged: inPhase.length,
          },
    forecasts: forecasts.map(({ goalEventId, history }) => {
      const then = history.find(
        ({ weekOf: of }) => of === daysBefore(week.weekOf, 7)
      )?.today
      // As judged, so a Sunday Activity synced late counts and later Forecasts never move it; else the Week's own.
      const frozen = week.forecasts?.find(
        (at) => at.goalEventId === goalEventId
      )
      const now = frozen
        ? frozen.today
        : history.find(({ weekOf: of }) => of === week.weekOf)?.today
      return {
        goalEventId,
        today: then && now ? forecastMoveOf(then, now) : null,
      }
    }),
    ahead: {
      weekOf: monday,
      workoutIds: ahead.flatMap(({ workouts }) => workouts.map(({ id }) => id)),
      hardestDay: hardestOf(ahead),
      proposalIds: waiting
        .filter(({ days }) =>
          days.some((day) => monday <= day && day <= sunday)
        )
        .map(({ id }) => id),
    },
  }
}
