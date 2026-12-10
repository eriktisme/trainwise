import { and, eq, inArray, isNull, sql } from 'drizzle-orm'

import type { AthleteScope } from '@/domain/db/connection'

import type { AthletesQuestions } from '../app/ports'
import { numberChanges } from './postgres'
import { activities, activityQuestions } from './tables'

// Filters by Athlete even though row-level security would too, so either alone holds.
export const postgresAthletesQuestions = ({
  tx,
  athleteId,
}: AthleteScope): AthletesQuestions => {
  const ofActivities = (ids: readonly string[]) =>
    and(
      eq(activityQuestions.athleteId, athleteId),
      inArray(activityQuestions.activityId, [...ids])
    )
  // Numbered again, so the phone's next Update brings each Activity with its question.
  const sendAgain = async (ids: readonly string[]): Promise<void> => {
    if (ids.length === 0) return
    await tx
      .update(activities)
      .set({ storedSeq: null })
      .where(
        and(
          eq(activities.athleteId, athleteId),
          inArray(activities.id, [...ids])
        )
      )
    await numberChanges(tx, athleteId)
  }
  return {
    ask: async (questions) => {
      if (questions.length === 0) return 0
      const asked = await tx
        .insert(activityQuestions)
        .values(
          questions.map(({ activityId, reasons, expiresOn }) => ({
            activityId,
            athleteId,
            reasons: [...reasons],
            expiresOn,
          }))
        )
        .onConflictDoNothing({
          target: [activityQuestions.athleteId, activityQuestions.activityId],
        })
        .returning({ activityId: activityQuestions.activityId })
      await sendAgain(asked.map((row) => row.activityId))
      return asked.length
    },
    withdraw: async (activityIds) => {
      if (activityIds.length === 0) return
      const withdrawn = await tx
        .update(activityQuestions)
        .set({ withdrawnAt: sql`now()` })
        .where(
          and(
            ofActivities(activityIds),
            isNull(activityQuestions.answer),
            isNull(activityQuestions.withdrawnAt)
          )
        )
        .returning({ activityId: activityQuestions.activityId })
      await sendAgain(withdrawn.map((row) => row.activityId))
    },
    find: async (activityId) => {
      const [row] = await tx
        .select({
          expiresOn: activityQuestions.expiresOn,
          withdrawnAt: activityQuestions.withdrawnAt,
          answer: activityQuestions.answer,
        })
        .from(activityQuestions)
        .where(ofActivities([activityId]))
      return row === undefined
        ? null
        : {
            expiresOn: row.expiresOn,
            withdrawn: row.withdrawnAt !== null,
            answer: row.answer,
          }
    },
    hasActivity: async (activityId) => {
      const [row] = await tx
        .select({ id: activities.id })
        .from(activities)
        .where(
          and(
            eq(activities.athleteId, athleteId),
            eq(activities.id, activityId)
          )
        )
      return row !== undefined
    },
    answer: async (activityId, answer, painId) => {
      // Only while not withdrawn, so a race with matching never leaves one both withdrawn and answered.
      const waiting = and(
        ofActivities([activityId]),
        isNull(activityQuestions.withdrawnAt)
      )
      const changed = await tx
        .update(activityQuestions)
        .set({ answer, painId, answeredAt: sql`now()` })
        .where(
          and(
            waiting,
            sql`(${activityQuestions.answer}, ${activityQuestions.painId}) is distinct from (${answer}::training.question_answer, ${painId}::uuid)`
          )
        )
        .returning({ activityId: activityQuestions.activityId })
      if (changed.length > 0) {
        await sendAgain(changed.map((row) => row.activityId))
        return true
      }
      // The same answer again changes nothing, and is still kept.
      const [same] = await tx
        .select({ activityId: activityQuestions.activityId })
        .from(activityQuestions)
        .where(waiting)
      return same !== undefined
    },
  }
}
