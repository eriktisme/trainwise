import { eq } from 'drizzle-orm'

import { type MirroredThresholds, timeZoneOf } from '@/domain/contexts/athletes'
import { measuredActivitiesBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import {
  ENGINE_VERSION,
  isThresholdTest,
  THRESHOLD_WINDOW_DAYS,
  type ThresholdsInput,
} from '@/domain/engine'

import type { AthletesThresholdAnswers } from '../app/ports'
import { daysBefore } from '../domain/season-plan'
import {
  evidenceThroughOf,
  thresholdsInputFrom,
} from '../domain/threshold-proposal'
import { workoutIdOf } from '../domain/workouts'
import { daysPlannedBetween } from '../queries/workouts'
import { thresholdProposalAnswers } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesThresholdAnswers = ({
  tx,
  athleteId,
}: AthleteScope): AthletesThresholdAnswers => ({
  all: async () =>
    (
      await tx
        .select()
        .from(thresholdProposalAnswers)
        .where(eq(thresholdProposalAnswers.athleteId, athleteId))
    )
      // The answer type is shared with Proposals, but a Threshold Proposal is never withdrawn.
      .flatMap(({ answer, ...row }) =>
        answer === 'withdrawn'
          ? []
          : [
              {
                proposalId: row.proposalId,
                sport: row.sport,
                measure: row.measure,
                evidenceThrough: row.evidenceThrough,
                answer,
              },
            ]
      ),
  add: async (proposal, answer, input) => {
    await tx.insert(thresholdProposalAnswers).values({
      proposalId: proposal.id,
      athleteId,
      sport: proposal.sport,
      measure: proposal.measure,
      current: proposal.current,
      proposed: proposal.likely,
      evidenceThrough: evidenceThroughOf(proposal),
      answer,
      engineVersion: ENGINE_VERSION,
      engineInput: input,
    })
  },
})

/*
 * Copies the Thresholds and the measured runs and rides of the last six
 * weeks onto the engine's own input, each Activity on the day it started
 * where the Athlete is, as for Forecasts, and each that carried out a
 * Threshold Test with what the test showed.
 */
export const thresholdsInputOf =
  (athlete: AthleteScope) =>
  async (
    today: string,
    thresholds: MirroredThresholds | undefined
  ): Promise<ThresholdsInput | null> => {
    if (thresholds === undefined) return null
    const from = daysBefore(today, THRESHOLD_WINDOW_DAYS + 1)
    const activities = await measuredActivitiesBetween(
      athlete,
      new Date(`${from}T00:00:00Z`),
      new Date(`${daysBefore(today, -2)}T00:00:00Z`)
    )
    // Most windows hold no matched Activity, so they never read the plans.
    const tests = activities.some(({ workoutId }) => workoutId !== null)
      ? new Set(
          (await daysPlannedBetween(athlete, from, daysBefore(today, -1)))
            .flatMap(({ workouts }) => workouts)
            .filter(({ workout }) => isThresholdTest(workout))
            .map(({ key }) => workoutIdOf(athlete.athleteId, key))
        )
      : new Set<string>()
    return thresholdsInputFrom(
      today,
      thresholds,
      activities,
      (await timeZoneOf(athlete)) ?? null,
      tests
    )
  }
