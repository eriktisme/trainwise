import { redraftSeasonPlan, whyPlanStays } from '@/domain/contexts/planning'
import type { JobsConnection } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'
import { messageIdFor, type QueuedMessage, whenRecorded } from '@/domain/outbox'

import { type Delivered, handledAsAthlete, handledWithoutWork } from './handled'

/*
 * Drafts the Athlete's Season Plan again once their changes settle. Each
 * message waits in the queue first, so in a burst of changes only the last
 * one drafts. The Draft and the record that the message was handled commit
 * in one transaction, so a message delivered twice drafts once. It acts for
 * the Athlete only through asRealAthlete, which never acts for a Synthetic one.
 */
export const deliverSeasonPlanInputsChanged = async (
  connection: JobsConnection,
  message: QueuedMessage,
  launch: LaunchSettings
): Promise<Delivered> => {
  const recorded = await whenRecorded(connection, message)
  if (recorded === null || recorded.hasLater)
    return handledWithoutWork(
      connection,
      message,
      recorded === null ? 'message forgotten' : 'a later change drafts'
    )
  return handledAsAthlete(connection, message, async (athlete) => {
    const noAccess = await whyPlanStays(athlete, launch)
    if (noAccess !== undefined) return noAccess
    const drafted = await redraftSeasonPlan(athlete, {
      id: messageIdFor(`season-plan-draft:${message.id}`),
    })
    if (typeof drafted === 'string') return drafted
    return drafted.status === 'accepted' ? 'drafted' : drafted.reason
  })
}
