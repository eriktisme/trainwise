import {
  EFFORT_WINDOW_DAYS,
  FITNESS_HISTORY_DAYS,
  type Forecast,
  type ForecastActivity,
  type ForecastInput,
  type GoalEvent,
  type JudgedWeek,
  type SeasonPlan,
} from '@/domain/engine'

import { daysBefore } from './season-plan'

/** The four weeks before today whose Workouts say how closely the plan was followed. */
export const PLAN_FOLLOWED_DAYS = 28

/** The input a Forecast is kept with: all of it but the Season Plan, which the stored Version ID names. */
export type StoredForecastInput = Omit<ForecastInput, 'plan'>

/** What a run of Forecasts reads once, for every Goal Event and every day it works one out for. */
export interface ForecastSources {
  readonly thresholds: ForecastInput['thresholds']
  /** The Athlete's weight, as the Provider holds it; null when it holds none. */
  readonly weightKilograms: number | null
  /** The Activities from a Fitness history before the first day to the last, oldest first, measures included. */
  readonly activities: readonly ForecastActivity[]
  readonly plan: {
    readonly versionId: string
    readonly plan: SeasonPlan
  } | null
  /** The approved Season Plan's Workouts on each day from four weeks before the first day, a Goal Event's race left out. */
  readonly planned: readonly {
    readonly date: string
    readonly workoutIds: readonly string[]
  }[]
  /** The Workouts an Activity carried out or stood in for. */
  readonly done: ReadonlySet<string>
  /** Every Week of an approved Season Plan judged so far, oldest first. */
  readonly judgedWeeks: readonly JudgedWeek[]
}

/** The Monday of the week holding `day`, which a Forecast is kept for. */
export const weekOf = (day: string): string =>
  daysBefore(day, (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7)

/** A Goal Event's Forecast on one day, kept as its week's, with what it was worked out from. */
export interface StoredForecast {
  readonly goalEventId: string
  readonly weekOf: string
  readonly day: string
  readonly input: StoredForecastInput
  readonly seasonPlanVersionId: string | null
  readonly forecast: Forecast
}

/** How many of the plan's Workouts were due in the four weeks before `today`, and how many were done; null with none due. */
export const planFollowedOf = (
  sources: Pick<ForecastSources, 'planned' | 'done'>,
  today: string
): ForecastInput['planFollowed'] => {
  const from = daysBefore(today, PLAN_FOLLOWED_DAYS)
  const due = sources.planned
    .filter(({ date }) => from <= date && date < today)
    .flatMap(({ workoutIds }) => workoutIds)
  if (due.length === 0) return null
  return {
    due: due.length,
    done: due.filter((id) => sources.done.has(id)).length,
  }
}

/*
 * The engine's input for a Goal Event on `today`, field by field. Only the
 * Activities the engine counts go in, and only the recent ones and those of
 * the weeks before a race keep their measures, the only ones it reads, so a
 * stored input stays small and still gives the same Forecast.
 */
export const forecastInputOf = (
  sources: ForecastSources,
  today: string,
  goalEvent: GoalEvent
): ForecastInput => {
  const fitnessFrom = daysBefore(today, FITNESS_HISTORY_DAYS)
  const effortsFrom = daysBefore(today, EFFORT_WINDOW_DAYS)
  // Its own day never counts, so the Forecast a race is recapped against is the one from before it.
  const counted = sources.activities.filter(
    ({ on }) => fitnessFrom < on && on <= today && on < goalEvent.date
  )
  // A race is set against the efforts of the weeks before it.
  const raceDays = counted.flatMap(({ on, race }) =>
    race === true ? [on] : []
  )
  const measured = (on: string) =>
    on > effortsFrom ||
    raceDays.some((day) => on < day && on > daysBefore(day, EFFORT_WINDOW_DAYS))
  return {
    today,
    goalEvent: {
      id: goalEvent.id,
      name: goalEvent.name,
      date: goalEvent.date,
      sport: goalEvent.sport,
      distanceMeters: goalEvent.distanceMeters,
      climbingMeters: goalEvent.climbingMeters ?? null,
      courseType: goalEvent.courseType ?? null,
      priority: goalEvent.priority,
      minimumTarget: goalEvent.minimumTarget,
      stretchTarget: goalEvent.stretchTarget,
    },
    // A Threshold set after the day, as seeding a past week finds, did not hold yet.
    thresholds: sources.thresholds.flatMap(({ confirmedOn, ...each }) =>
      each.setOn !== null && each.setOn > today
        ? []
        : [
            confirmedOn === undefined || confirmedOn > today
              ? each
              : { ...each, confirmedOn },
          ]
    ),
    activities: counted.map((activity) =>
      measured(activity.on)
        ? activity
        : {
            ...activity,
            best20MinutePower: null,
            paceByHeartRate: null,
            heartRateDrift: null,
          }
    ),
    plan: sources.plan?.plan ?? null,
    planFollowed: planFollowedOf(sources, today),
    weightKilograms: sources.weightKilograms,
    // A Week closes on the Monday after it, so only those before today's count, as seeding a past week finds.
    judgedWeeks: sources.judgedWeeks.filter(
      (week) => week.weekOf < weekOf(today)
    ),
  }
}
