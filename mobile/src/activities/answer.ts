import { and, eq, ne } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { PhoneMatch } from '@/db/schema'
import type { Apply } from '@/outbox/replay'

/** Whether TrainWise still takes the Athlete's answer about this Activity: one that matched nothing, or one already answered. */
export const isAnswerable = (match: PhoneMatch | null): boolean =>
  match !== null && match.status !== 'matched'

/**
 * What `explainActivity` shows at once, following the training context's
 * rules: only an Activity waiting for, or already given, an answer takes one,
 * and never as a Workout another Activity already counts as. A replaced
 * Workout's comparison arrives with the next Update.
 */
export const applyExplain: Apply<'explainActivity'> = (tx, answer) => {
  const activity = tx
    .select({ match: schema.activities.match })
    .from(schema.activities)
    .where(eq(schema.activities.id, answer.activityId))
    .get()
  if (activity === undefined || !isAnswerable(activity.match)) return
  if (answer.answer !== 'replaced') {
    tx.update(schema.activities)
      .set({ match: { status: answer.answer }, workoutId: null })
      .where(eq(schema.activities.id, answer.activityId))
      .run()
    return
  }
  const taken = tx
    .select({ id: schema.activities.id })
    .from(schema.activities)
    .where(
      and(
        eq(schema.activities.workoutId, answer.workoutId),
        ne(schema.activities.id, answer.activityId)
      )
    )
    .get()
  const { match } = activity
  // The same answer again keeps the comparison TrainWise already sent.
  const same =
    match !== null &&
    'workoutId' in match &&
    match.workoutId === answer.workoutId
  if (taken !== undefined || same) return
  tx.update(schema.activities)
    .set({
      match: {
        status: 'replaced',
        workoutId: answer.workoutId,
        comparison: null,
      },
      workoutId: answer.workoutId,
    })
    .where(eq(schema.activities.id, answer.activityId))
    .run()
}
