import type { Interruption } from '@repo/contracts'

import type { Write } from '@/subscription/start-change'
import { newId } from '@/outbox/send'
import { dayOf } from '@/time-off/rules'
import { updateNow } from '@/update/background'
import type { Database } from '@/db/database'

import { answerTimeOffDraft } from './rows'

/**
 * Adds time off the Coach drafted, as drafted or as the Athlete changed it,
 * under the draft's ID, and asks for a Draft of the plan at once rather than
 * after the delay TrainWise waits for more changes; the change's own Draft
 * then finds the plan already drafted from it, so only one comes.
 */
export const addDraftedTimeOff = (
  db: Database,
  write: Write,
  turnId: string,
  timeOff: Interruption
): Promise<unknown> => {
  write({ name: 'addInterruption', payload: timeOff })
  const draftId = newId()
  write({
    name: 'draftSeasonPlan',
    payload: { id: draftId, startsOn: dayOf(new Date()) },
  })
  answerTimeOffDraft(db, turnId, timeOff.id, { added: { draftId } })
  // An Update sends both first, then brings the Draft the Training Engine made.
  return updateNow(db)
}
