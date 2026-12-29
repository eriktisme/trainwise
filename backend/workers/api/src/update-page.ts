import {
  EXERCISE_LIST_PARAMETER,
  heldSeasonPlans,
  type ImportProgress,
  type Interruption as PhoneInterruption,
  MOST_EXERCISE_MARKS,
  MOST_LISTED_EXERCISES,
  STILL_POSSIBLE_PARAMETER,
  UpdatePage,
} from '@repo/contracts'

import type { MirroredThresholds } from '@/domain/contexts/athletes'
import type { Import } from '@/domain/contexts/providers'

import { forecastsForPhone } from './forecasts'
import { insightsForPhone } from './insights'
import { racesForPhone } from './races'
import { raceWeeksForPhone } from './race-weeks'
import {
  exerciseChangesForPhone,
  holdsFormat,
  notPlannedForPhone,
  proposalsForPhone,
  seasonPlansForPhone,
} from './season-plans'
import { thresholdProposalsForPhone } from './threshold-proposals'
import { encodeCursor, type UpdatePlace } from './update-cursor'
import type { GatheredUpdatePage } from './updates'
import { workoutOptionsForPhone } from './workout-options'
import { isoInstant } from '@/domain/platform/time-zone'

const thresholdsForPhone = (thresholds: MirroredThresholds | undefined) =>
  thresholds === undefined
    ? null
    : {
        restingHeartRate: thresholds.restingHeartRate,
        mirroredAt: isoInstant(thresholds.mirroredAt),
        sports: thresholds.sports.map((sport) => ({
          ...sport,
          setAt: sport.setAt == null ? null : isoInstant(sport.setAt),
        })),
      }

const progressOf = (imported: Import | undefined): ImportProgress | null =>
  imported === undefined
    ? null
    : {
        status: imported.status,
        activities: imported.activities,
        startedAt: isoInstant(imported.connectedAt),
        finishedAt:
          imported.finishedAt == null ? null : isoInstant(imported.finishedAt),
      }

// A stored value the contract would refuse goes as unknown, so one odd row never stops every Update.
const atLeast = (floor: number, value: number | null) =>
  value !== null && value >= floor ? value : null
const aboveZero = (value: number | null) =>
  value !== null && value > 0 ? value : null

/**
 * One page of an Update as the phone keeps it, from what was gathered and
 * the query it asked with, which says what it already holds.
 */
export const updatePageForPhone = (
  {
    stored,
    imported,
    thresholds,
    goalEvents,
    availability,
    chosenSports,
    coachSettings,
    consents,
    entitlement,
    interruptions,
    seasonPlans,
    notPlanned,
    deliveries,
    missedWorkouts,
    proposals,
    painReports,
    workoutOptions,
    raceWeeks,
    forecasts,
    thresholdHistory,
    thresholdProposals,
    insights,
    races,
    weeklyReview,
    readiness,
    coachTurns,
    coachLimitRaisedAt,
    conversations,
    workoutReviews,
    exerciseChanges,
    exerciseList,
    exerciseMarks,
    athleteId,
  }: GatheredUpdatePage,
  after: UpdatePlace,
  query: Record<string, string | undefined>
): UpdatePage =>
  UpdatePage.parse({
    activities: {
      changed: stored.changed.map((activity) => ({
        id: activity.id,
        sport: activity.sport,
        name: activity.name,
        startedAt: isoInstant(activity.startedAt),
        durationSeconds: activity.durationSeconds,
        distanceMeters: atLeast(0, activity.distanceMeters),
        trainingLoad: atLeast(0, activity.trainingLoad),
        averageHeartRate: aboveZero(activity.averageHeartRate),
        averagePower: aboveZero(activity.averagePower),
        elevationGainMeters: atLeast(0, activity.elevationGainMeters ?? null),
        provider: activity.provider,
        deviceName: activity.deviceName ?? null,
        best20MinutePower: aboveZero(activity.best20MinutePower),
        paceByHeartRate: activity.paceByHeartRate,
        timeInZones: activity.timeInZones?.zones ?? null,
        bestEfforts: activity.bestEfforts,
        powerCurve: activity.powerCurve,
        bestsHidden: activity.bestsHidden,
        hiddenEfforts: activity.hiddenEfforts,
        exercises: activity.exercises,
        effort: activity.effort,
        match: activity.match,
        question: activity.question,
      })),
      removed: stored.removed,
    },
    thresholds: thresholdsForPhone(thresholds),
    goalEvents,
    availability: availability ?? null,
    chosenSports:
      chosenSports === undefined
        ? null
        : {
            sports: [...chosenSports.sports],
            strengthFocus: chosenSports.strengthFocus,
          },
    coachSettings: coachSettings ?? null,
    consents,
    entitlement,
    // Field by field, so nothing but type, dates, restriction, easing back in and the Sports Still Possible leaves for the phone.
    interruptions: interruptions.flatMap(
      ({
        id,
        type,
        startsOn,
        endsOn,
        restriction,
        easeBack,
        stillPossible,
      }): PhoneInterruption[] =>
        query[STILL_POSSIBLE_PARAMETER] === '1'
          ? [
              {
                id,
                type,
                startsOn,
                endsOn,
                restriction,
                easeBack,
                stillPossible: [...stillPossible],
              },
            ]
          : // A phone older than gear time off would refuse the whole page for one, so it gets none, and its plan still shows what replaced the rides.
            type === 'gear'
            ? []
            : [{ id, type, startsOn, endsOn, restriction, easeBack }]
    ),
    // Left out while the phone holds these Versions in the newest format both know, so an Import's quick Updates stay small.
    seasonPlans:
      query.seasonPlans ===
        heldSeasonPlans(
          seasonPlans.current?.id ?? null,
          seasonPlans.draft?.id ?? null
        ) && holdsFormat(query)
        ? undefined
        : seasonPlansForPhone(seasonPlans, athleteId),
    notPlanned: notPlannedForPhone(notPlanned),
    deliveries: deliveries.map((delivery) => ({
      ...delivery,
      updatedAt: isoInstant(delivery.updatedAt),
    })),
    missedWorkouts: missedWorkouts.map(({ workoutId, date, reasons }) => ({
      workoutId,
      date,
      ...(reasons.length === 0 ? {} : { reasons: [...reasons] }),
    })),
    proposals: proposalsForPhone(proposals, athleteId),
    // Field by field, so nothing but the closed choices and the day leaves for the phone.
    painReports: painReports.map(
      ({ id, reportedOn, area, severity, changesMovement }) => ({
        id,
        reportedOn,
        area,
        severity,
        changesMovement,
      })
    ),
    ...(workoutOptions === null
      ? {}
      : {
          workoutOptions: workoutOptionsForPhone(workoutOptions, athleteId),
        }),
    ...(raceWeeks === null
      ? {}
      : { raceWeeks: raceWeeksForPhone(raceWeeks, athleteId) }),
    ...(forecasts === null ? {} : { forecasts: forecastsForPhone(forecasts) }),
    ...(thresholdHistory === null
      ? {}
      : {
          thresholdHistory: thresholdHistory.map((change) => ({
            ...change,
            setAt: isoInstant(change.setAt),
          })),
        }),
    ...(insights === null ? {} : { insights: insightsForPhone(insights) }),
    ...(races === null ? {} : { races: racesForPhone(races) }),
    ...(weeklyReview === undefined ? {} : { weeklyReview }),
    ...(thresholdProposals === null
      ? {}
      : {
          thresholdProposals: thresholdProposalsForPhone(
            thresholdProposals,
            athleteId
          ),
        }),
    ...(readiness === null
      ? {}
      : {
          readiness: {
            ...readiness.stored.readiness,
            workedOutAt: isoInstant(readiness.stored.workedOutAt),
          },
          wellness: readiness.week.map(({ day, values }) => ({
            day,
            values: values.map(({ measure, value, plausible, provider }) => ({
              measure,
              value,
              plausible,
              provider,
            })),
          })),
          // A day asked nothing sends none.
          checkIn:
            readiness.checkIn === undefined ||
            readiness.checkIn.questions.length === 0
              ? null
              : readiness.checkIn,
        }),
    exerciseChanges: exerciseChangesForPhone(exerciseChanges),
    exerciseMarks: exerciseMarks
      .slice(0, MOST_EXERCISE_MARKS)
      .map(
        ({
          hevyTemplateId,
          mark,
          title,
          primaryMuscleGroup,
          equipment,
          markedAt,
        }) => ({
          hevyTemplateId,
          mark,
          title: title.slice(0, 200),
          primaryMuscleGroup,
          equipment,
          markedAt: isoInstant(markedAt),
        })
      ),
    ...(exerciseList === undefined ||
    (exerciseList !== null &&
      query[EXERCISE_LIST_PARAMETER] === isoInstant(exerciseList.readAt))
      ? {}
      : {
          exerciseList:
            exerciseList === null
              ? null
              : {
                  readAt: isoInstant(exerciseList.readAt),
                  exercises: exerciseList.exercises.slice(
                    0,
                    MOST_LISTED_EXERCISES
                  ),
                },
        }),
    ...(coachTurns === null ? {} : { coachTurns: coachTurns.turns }),
    ...(coachLimitRaisedAt === undefined
      ? {}
      : {
          coachLimitRaisedAt:
            coachLimitRaisedAt === null ? null : isoInstant(coachLimitRaisedAt),
        }),
    ...(conversations === null
      ? {}
      : {
          conversations: conversations.map(
            ({ id, pinnedAt, archivedAt, deletedAt }) => ({
              id,
              pinnedAt: pinnedAt == null ? null : isoInstant(pinnedAt),
              archivedAt: archivedAt == null ? null : isoInstant(archivedAt),
              deletedAt: deletedAt == null ? null : isoInstant(deletedAt),
            })
          ),
        }),
    ...(workoutReviews === null
      ? {}
      : {
          workoutReviews: workoutReviews.map(
            ({ activityId, readAt, dismissedAt }) => ({
              activityId,
              readAt: readAt == null ? null : isoInstant(readAt),
              dismissedAt: dismissedAt == null ? null : isoInstant(dismissedAt),
            })
          ),
        }),
    cursor: encodeCursor({
      position: stored.position,
      coach: coachTurns === null ? after.coach : coachTurns.position,
    }),
    hasMore: stored.hasMore || (coachTurns?.hasMore ?? false),
    import: progressOf(imported),
  })
