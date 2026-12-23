import {
  availabilityOf,
  chosenSportsOf,
  interruptionsOf,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import {
  activitiesDoing,
  activitiesOnDaysBetween,
} from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import {
  beforeTimeOffOf,
  type ExercisePreferences,
  type PlanInput,
  timeOffBefore,
} from '@/domain/engine'

import {
  daysBefore,
  RECENT_DAYS,
  recentSessionsOf,
} from '../domain/season-plan'
import { preferencesOf } from '../domain/exercise-marks'
import type { PainReport } from '../domain/pain'
import { goalEventsOf } from '../queries/goal-events'
import { workoutsPlannedBetween } from '../queries/workouts'
import { postgresAthletesExerciseMarks } from './exercise-marks-postgres'
import { postgresAthletesPainReports } from './pain-postgres'

/*
 * Copies the Athlete's records onto the engine's own input, field by field,
 * so the stored input holds only what the engine reads. An Activity counts
 * on its own day, where the Athlete was, so an evening run west of UTC on
 * the day before the first day is history and a morning run east of it on
 * the first day is not.
 */
export const planInputOf =
  (athlete: AthleteScope) =>
  async (startsOn: string): Promise<PlanInput | null> => {
    const availability = await availabilityOf(athlete)
    if (availability === undefined) return null
    const thresholds = await thresholdsOf(athlete)
    const chosen = await chosenSportsOf(athlete)
    const recentFrom = daysBefore(startsOn, RECENT_DAYS)
    const recent = await activitiesOnDaysBetween(athlete, recentFrom, startsOn)
    const goalEvents = await goalEventsOf(athlete)
    // One that carried out a Goal Event was raced, whatever the Provider calls it. Looked up only with one in those days, since most Updates have none.
    const racedGoalEvents = goalEvents.some(
      ({ date }) => date >= recentFrom && date <= startsOn
    )
      ? await activitiesDoing(
          athlete,
          (await workoutsPlannedBetween(athlete, recentFrom, startsOn)).flatMap(
            ({ workouts }) =>
              workouts
                .filter(({ seconds }) => seconds === null)
                .map(({ id }) => id)
          )
        )
      : new Set<string>()
    const sessions = recent.map((activity) => ({
      on: activity.on,
      sport: activity.sport,
      durationSeconds: activity.durationSeconds,
      raced: activity.race === true || racedGoalEvents.has(activity.id),
    }))
    const input: PlanInput = {
      startsOn,
      goalEvents,
      availability: {
        hoursPerWeek: availability.hoursPerWeek,
        preferredDays: availability.preferredDays.map(({ day, times }) => ({
          day,
          times: [...times],
        })),
        doubleDays: [...availability.doubleDays],
        gymAccess: availability.gymAccess,
      },
      interruptions: (await interruptionsOf(athlete)).map(
        ({
          id,
          type,
          startsOn: from,
          endsOn,
          restriction,
          easeBack,
          stillPossible,
        }) => ({
          id,
          type,
          startsOn: from,
          endsOn,
          restriction,
          easeBack,
          // Left out when empty, so an input with none reads as one stored before engine 1.34.0.
          ...(stillPossible.length === 0
            ? {}
            : { stillPossible: [...stillPossible] }),
        })
      ),
      thresholds: (thresholds?.sports ?? []).map((each) => ({
        sport: each.sport,
        thresholdPace: each.thresholdPace,
        thresholdPower: each.thresholdPower,
        thresholdHeartRate: each.thresholdHeartRate,
        paceZones: each.paceZones.map(({ name, upTo }) => ({ name, upTo })),
        powerZones: each.powerZones.map(({ name, upTo }) => ({ name, upTo })),
        heartRateZones: each.heartRateZones.map(({ name, upTo }) => ({
          name,
          upTo,
        })),
      })),
      recentActivities: recent.map((activity) => ({
        on: activity.on,
        sport: activity.sport,
        trainingLoad: activity.trainingLoad,
      })),
      recentRuns: recentSessionsOf('running', sessions),
      recentRides: recentSessionsOf('cycling', sessions),
      // Left empty, so every weight is a reps-in-reserve cue: the Athlete adds weight themselves, from what they lifted last time.
      strengthHistory: [],
      // Left out until the Athlete chooses, so the engine works their Sports out as it did before.
      ...(chosen === undefined
        ? {}
        : {
            sports: [...chosen.sports],
            // Only when full body, so an input with no choice stays as every Version before 1.22.0 stored it.
            ...(chosen.strengthFocus === 'full body'
              ? { strengthFocus: chosen.strengthFocus }
              : {}),
          }),
      ...exercisePreferencesOf(
        preferencesOf(await postgresAthletesExerciseMarks(athlete).list())
      ),
      ...painReportsOf(
        await postgresAthletesPainReports(athlete).since(
          daysBefore(startsOn, RECENT_DAYS)
        )
      ),
    }
    // Time off and the return from it can outlast the recent days, so what came before is read apart.
    const from = timeOffBefore(input)
    if (from === null) return input
    const before = (
      await activitiesOnDaysBetween(athlete, daysBefore(from, 28), from)
    ).map((activity) => ({
      on: activity.on,
      sport: activity.sport,
      trainingLoad: activity.trainingLoad,
      durationSeconds: activity.durationSeconds,
      raced:
        activity.race === true ||
        goalEvents.some(
          ({ date, sport }) => date === activity.on && sport === activity.sport
        ),
    }))
    return {
      ...input,
      beforeTimeOff: beforeTimeOffOf(
        from,
        before,
        recentSessionsOf('running', before),
        recentSessionsOf('cycling', before)
      ),
    }
  }

// Left out without any, so an input from before them still repeats exactly.
const exercisePreferencesOf = (preferences: ExercisePreferences | undefined) =>
  preferences === undefined ? {} : { exercisePreferences: preferences }

// Left out without any, so an input from before Pain Reports still repeats exactly.
const painReportsOf = (reports: readonly PainReport[]) =>
  reports.length === 0
    ? {}
    : {
        painReports: reports.map(
          ({ id, reportedOn, area, severity, changesMovement }) => ({
            id,
            reportedOn,
            area,
            severity,
            changesMovement,
          })
        ),
      }
