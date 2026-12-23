import {
  availabilityOf,
  chosenSportsOf,
  interruptionsOf,
  thresholdsOf,
} from '@/domain/contexts/athletes'
import { activitiesOnDaysBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import type { ExercisePreferences, PlanInput } from '@/domain/engine'

import { daysBefore, RECENT_DAYS } from '../domain/season-plan'
import { preferencesOf } from '../domain/exercise-marks'
import type { PainReport } from '../domain/pain'
import { goalEventsOf } from '../queries/goal-events'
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
    const recent = await activitiesOnDaysBetween(
      athlete,
      daysBefore(startsOn, RECENT_DAYS),
      startsOn
    )
    return {
      startsOn,
      goalEvents: await goalEventsOf(athlete),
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
