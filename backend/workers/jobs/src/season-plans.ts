import { asRealAthlete } from '@/domain/contexts/athletes'
import { redraftSeasonPlan } from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLater,
  messageIdFor,
  type QueuedMessage,
} from '@/domain/outbox'

/*
 * Drafts the Athlete's Season Plan again once their changes settle. Each
 * message waits in the queue first, so in a burst of changes only the last
 * one drafts. The Draft's ID comes from the message, so a second delivery
 * finds it rather than drafting twice. It acts for the Athlete only through
 * asRealAthlete, which never acts for a Synthetic Athlete.
 */
export const deliverSeasonPlanInputsChanged = async (
  connection: JobsConnection,
  message: QueuedMessage,
  now: Date
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const outcome = (await hasLater(connection, message))
    ? 'a later change drafts'
    : await asRealAthlete(connection, message.athleteId, async (athlete) => {
        const drafted = await redraftSeasonPlan(athlete, {
          id: messageIdFor(`season-plan-draft:${message.id}`),
          // TrainWise does not know the Athlete's time zone yet, so the Draft starts on today in UTC.
          startsOn: now.toISOString().slice(0, 10),
        })
        if (drafted === 'unchanged') return 'unchanged'
        return drafted.status === 'accepted' ? 'drafted' : drafted.reason
      })
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: outcome ?? 'not a real athlete',
  }
}
