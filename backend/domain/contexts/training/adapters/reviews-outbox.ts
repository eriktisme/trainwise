import type { AthleteScope } from '@/domain/db/connection'
import { messageIdFor, recordMessage } from '@/domain/outbox'

import type { WorkoutReviews } from '../app/ports'

/** Records each ask in the transaction that decided it, named after its Activity, so it is recorded once however often matching runs. */
export const outboxWorkoutReviews = (
  athlete: AthleteScope
): WorkoutReviews => ({
  ask: async (activityId) => {
    await recordMessage(athlete, {
      type: 'write workout review',
      id: messageIdFor(`workout-review:${activityId}`),
      payload: { activityId, again: false },
    })
  },
  askAgain: async (activityId) => {
    await recordMessage(athlete, {
      type: 'write workout review',
      id: messageIdFor(`workout-review-again:${activityId}`),
      payload: { activityId, again: true },
    })
  },
})
