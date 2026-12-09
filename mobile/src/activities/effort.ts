import { eq } from 'drizzle-orm'

import * as schema from '@/db/schema'
import type { Apply } from '@/outbox/replay'

/** The efforts offered, a step of two on TrainWise's 1 to 10, with the words VoiceOver reads for each. */
export const EFFORTS = [
  { value: 2, words: 'easy' },
  { value: 4, words: 'steady' },
  { value: 6, words: 'hard' },
  { value: 8, words: 'very hard' },
  { value: 10, words: 'the hardest you could' },
] as const

/** What `rateEffort` shows at once: the Athlete's effort on their own Activity, or none once taken back. */
export const applyRateEffort: Apply<'rateEffort'> = (
  tx,
  { activityId, effort }
) => {
  tx.update(schema.activities)
    .set({ effort })
    .where(eq(schema.activities.id, activityId))
    .run()
}
