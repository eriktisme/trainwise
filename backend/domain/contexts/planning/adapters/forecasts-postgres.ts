import { and, eq, isNull, notInArray, sql } from 'drizzle-orm'

import { thresholdsOf, timeZoneOf } from '@/domain/contexts/athletes'
import {
  activitiesStartedBetween,
  measuredActivitiesBetween,
  workoutsDoneBetween,
} from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import { EFFORT_WINDOW_DAYS, FITNESS_HISTORY_DAYS } from '@/domain/engine'
import { dayIn } from '@/domain/platform/time-zone'

import type { AthletesForecasts } from '../app/forecasts'
import { type ForecastSources, PLAN_FOLLOWED_DAYS } from '../domain/forecast'
import { daysBefore } from '../domain/season-plan'
import { workoutsPlannedBetween } from '../queries/workouts'
import { currentSeasonPlanOf } from '../queries/season-plans'
import type { GoalEvent } from '../domain/goal-event'
import { toGoalEvent } from './rows'
import { forecasts, goalEvents } from './tables'
import { engineThresholdsOf } from './threshold-proposals-postgres'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesForecasts = ({
  tx,
  athleteId,
}: AthleteScope): AthletesForecasts => ({
  store: async (worked) => {
    if (worked.length === 0) return
    await tx
      .insert(forecasts)
      .values(
        worked.map((each) => ({
          athleteId,
          goalEventId: each.goalEventId,
          weekOf: each.weekOf,
          day: each.day,
          engineVersion: each.forecast.engineVersion,
          engineInput: each.input,
          seasonPlanVersionId: each.seasonPlanVersionId,
          forecast: each.forecast,
        }))
      )
      .onConflictDoUpdate({
        target: [forecasts.athleteId, forecasts.goalEventId, forecasts.weekOf],
        set: {
          day: sql`excluded.day`,
          engineVersion: sql`excluded.engine_version`,
          engineInput: sql`excluded.engine_input`,
          seasonPlanVersionId: sql`excluded.season_plan_version_id`,
          forecast: sql`excluded.forecast`,
          workedOutAt: sql`now()`,
        },
      })
  },
  keepOnly: async (goalEventIds) => {
    await tx
      .delete(forecasts)
      .where(
        and(
          eq(forecasts.athleteId, athleteId),
          goalEventIds.length === 0
            ? undefined
            : notInArray(forecasts.goalEventId, [...goalEventIds])
        )
      )
  },
})

/*
 * The Athlete's Goal Events, held until this transaction ends, so one
 * deleted meanwhile waits and then deletes the Forecasts kept here too.
 */
export const heldGoalEventsOf = async ({
  tx,
  athleteId,
}: AthleteScope): Promise<GoalEvent[]> =>
  (
    await tx
      .select()
      .from(goalEvents)
      .where(
        and(eq(goalEvents.athleteId, athleteId), isNull(goalEvents.removedAt))
      )
      // In one order, so two runs never wait on each other's locks.
      .orderBy(goalEvents.id)
      .for('share')
  ).map(toGoalEvent)

const startOf = (day: string) => new Date(`${day}T00:00:00Z`)

/*
 * Reads what the Forecasts from `from` to `until` rest on, once for every
 * day and Goal Event. An Activity counts on the day it started where the
 * Athlete is, as their today does, or with no time zone on its UTC date,
 * which a today furthest east never falls behind; so a day either side is
 * read.
 */
export const forecastSourcesOf =
  (athlete: AthleteScope) =>
  async (from: string, until: string): Promise<ForecastSources> => {
    const after = daysBefore(until, -2)
    const zone = (await timeZoneOf(athlete)) ?? 'UTC'
    const all = await activitiesStartedBetween(
      athlete,
      startOf(daysBefore(from, FITNESS_HISTORY_DAYS + 1)),
      startOf(after)
    )
    const measured = new Map(
      (
        await measuredActivitiesBetween(
          athlete,
          startOf(daysBefore(from, EFFORT_WINDOW_DAYS + 1)),
          startOf(after)
        )
      ).map((each) => [each.id, each])
    )
    const thresholds = await thresholdsOf(athlete)
    const current = await currentSeasonPlanOf(athlete)
    const followedFrom = daysBefore(from, PLAN_FOLLOWED_DAYS)
    const yesterday = daysBefore(until, 1)
    return {
      thresholds:
        thresholds === undefined ? [] : engineThresholdsOf(thresholds),
      activities: all.map((activity) => ({
        on: dayIn(activity.startedAt, zone),
        sport: activity.sport,
        durationSeconds: activity.durationSeconds,
        distanceMeters: activity.distanceMeters,
        trainingLoad: activity.trainingLoad,
        best20MinutePower: measured.get(activity.id)?.best20MinutePower ?? null,
        paceByHeartRate: measured.get(activity.id)?.paceByHeartRate ?? null,
      })),
      plan:
        current === null ? null : { versionId: current.id, plan: current.plan },
      planned: (
        await workoutsPlannedBetween(athlete, followedFrom, yesterday)
      ).map(({ date, workouts }) => ({
        date,
        // A Goal Event is raced rather than followed.
        workoutIds: workouts
          .filter(({ seconds }) => seconds !== null)
          .map(({ id }) => id),
      })),
      done: await workoutsDoneBetween(athlete, followedFrom, yesterday),
    }
  }
