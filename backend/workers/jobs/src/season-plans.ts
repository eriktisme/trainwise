import { asRealAthlete } from '@/domain/contexts/athletes'
import { redraftSeasonPlan } from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  messageIdFor,
  type QueuedMessage,
  recordHandledIn,
  whenRecorded,
} from '@/domain/outbox'

/** Rolls back a Draft whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

const noWork = async () => {}

/*
 * Drafts the Athlete's Season Plan again once their changes settle. Each
 * message waits in the queue first, so in a burst of changes only the last
 * one drafts. The Draft and the record that the message was handled commit
 * in one transaction, so a message delivered twice drafts once. It acts for
 * the Athlete only through asRealAthlete, which never acts for a Synthetic one.
 */
export const deliverSeasonPlanInputsChanged = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const recorded = await whenRecorded(connection, message)
  if (recorded === null || recorded.hasLater)
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome:
        recorded === null ? 'message forgotten' : 'a later change drafts',
    }
  const outcome = await asRealAthlete(
    connection,
    message.athleteId,
    async (athlete) => {
      const drafted = await redraftSeasonPlan(athlete, {
        id: messageIdFor(`season-plan-draft:${message.id}`),
        changedAt: recorded.recordedAt,
      })
      if (!(await recordHandledIn(athlete, message.id)))
        throw new AlreadyHandled()
      if (typeof drafted === 'string') return drafted
      return drafted.status === 'accepted' ? 'drafted' : drafted.reason
    }
  ).catch((error: unknown) => {
    if (error instanceof AlreadyHandled) return 'already handled'
    throw error
  })
  // A Synthetic Athlete, or a repeat, is only recorded or counted, as handleOnce does.
  if (outcome === undefined || outcome === 'already handled')
    return {
      delivered: await handleOnce(connection, message, noWork),
      outcome: outcome ?? 'not a real athlete',
    }
  return { delivered: 'handled', outcome }
}
