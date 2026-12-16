import { and, desc, eq, inArray } from 'drizzle-orm'

import {
  activitiesDoing,
  activitiesStartedBetween,
} from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import type { Forecast } from '@/domain/engine'

import { forecasts } from '../adapters/tables'
import type { RaceOfGoalEvent } from '../domain/goal-event'
import { daysBefore } from '../domain/season-plan'
import { workoutIdOf } from '../domain/workouts'
import { goalEventsOf } from './goal-events'
import { daysPlannedBetween } from './workouts'

const startOf = (day: string) => new Date(`${day}T00:00:00Z`)

/*
 * The Athlete's Goal Events from `from` to `until`, both included, whose
 * Workout in an approved Season Plan an Activity carried out, oldest first,
 * each with how long that Activity took and its last Forecast, kept as it
 * stood before the race. A Goal Event not raced, or raced off the plan,
 * is left out.
 */
export const racesOf = async (
  athlete: AthleteScope,
  from: string,
  until: string
): Promise<RaceOfGoalEvent[]> => {
  const goalEvents = (await goalEventsOf(athlete)).filter(
    ({ date }) => from <= date && date <= until
  )
  if (goalEvents.length === 0) return []
  const planned = (await daysPlannedBetween(athlete, from, until)).flatMap(
    ({ workouts }) => workouts
  )
  // A day either side, since an Activity counts on its day where the Athlete is.
  const activities = await activitiesStartedBetween(
    athlete,
    startOf(daysBefore(from, 1)),
    startOf(daysBefore(until, -2))
  )
  const kept = await lastForecastsOf(
    athlete,
    goalEvents.map(({ id }) => id)
  )
  const races: RaceOfGoalEvent[] = []
  for (const goalEvent of goalEvents) {
    const workout = planned.find(
      ({ workout }) =>
        workout.kind === 'goal-event' && workout.goalEventId === goalEvent.id
    )
    if (workout === undefined) continue
    const [activityId] = await activitiesDoing(athlete, [
      workoutIdOf(athlete.athleteId, workout.key),
    ])
    const activity = activities.find(({ id }) => id === activityId)
    if (activity === undefined) continue
    const forecast = kept.get(goalEvent.id)
    races.push({
      goalEventId: goalEvent.id,
      sport: goalEvent.sport,
      date: goalEvent.date,
      priority: goalEvent.priority,
      durationSeconds: activity.durationSeconds,
      minimumTarget: goalEvent.minimumTarget,
      stretchTarget: goalEvent.stretchTarget,
      onTheDay: forecast?.kind === 'range' ? forecast.onTheDay : null,
    })
  }
  return races
}

// Each Goal Event's newest Forecast, which for one already past is the one of its own day.
const lastForecastsOf = async (
  { tx, athleteId }: AthleteScope,
  goalEventIds: readonly string[]
): Promise<Map<string, Forecast>> => {
  const rows = await tx
    .selectDistinctOn([forecasts.goalEventId], {
      goalEventId: forecasts.goalEventId,
      forecast: forecasts.forecast,
    })
    .from(forecasts)
    .where(
      and(
        eq(forecasts.athleteId, athleteId),
        inArray(forecasts.goalEventId, [...goalEventIds])
      )
    )
    .orderBy(forecasts.goalEventId, desc(forecasts.weekOf))
  return new Map(
    rows.map(({ goalEventId, forecast }) => [goalEventId, forecast])
  )
}
