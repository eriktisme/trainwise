import { eq } from 'drizzle-orm'

import type { MirroredThresholds } from '@/domain/contexts/athletes'
import { measuredActivitiesBetween } from '@/domain/contexts/training'
import type { AthleteScope } from '@/domain/db/connection'
import {
  ENGINE_VERSION,
  THRESHOLD_WINDOW_DAYS,
  type ThresholdsInput,
} from '@/domain/engine'

import type { AthletesThresholdAnswers } from '../app/ports'
import { daysBefore } from '../domain/season-plan'
import { evidenceThroughOf } from '../domain/threshold-proposal'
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

const dayOf = (moment: Date) => moment.toISOString().slice(0, 10)

/** The Thresholds and Zones, field by field, with the day each was last set at the Provider. */
export const engineThresholdsOf = (
  thresholds: MirroredThresholds
): ThresholdsInput['thresholds'] =>
  thresholds.sports.map((each) => ({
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
    setOn: each.setAt === null ? null : dayOf(each.setAt),
  }))

/*
 * Copies the Thresholds and the measured runs and rides of the last six
 * weeks onto the engine's own input. As for planning, an Activity counts on
 * its UTC date.
 */
export const thresholdsInputOf =
  (athlete: AthleteScope) =>
  async (
    today: string,
    thresholds: MirroredThresholds | undefined
  ): Promise<ThresholdsInput | null> => {
    if (thresholds === undefined) return null
    const activities = await measuredActivitiesBetween(
      athlete,
      new Date(`${daysBefore(today, THRESHOLD_WINDOW_DAYS)}T00:00:00Z`),
      new Date(`${daysBefore(today, -1)}T00:00:00Z`)
    )
    return {
      today,
      thresholds: engineThresholdsOf(thresholds),
      activities: activities.flatMap(({ id, sport, startedAt, ...measures }) =>
        sport === 'running' || sport === 'cycling'
          ? [
              {
                id,
                on: dayOf(startedAt),
                sport,
                best20MinutePower: measures.best20MinutePower,
                paceByHeartRate: measures.paceByHeartRate,
              },
            ]
          : []
      ),
    }
  }
