import {
  asRealAthlete,
  athletesWithoutAccess,
  type EntitlementRefresh,
  hasAccess,
  noteRevenueCatCustomer,
  readRevenueCat,
  type RevenueCatAnswer,
  type RevenueCatEvent,
  RevenueCatRefused,
  type RevenueCatSettings,
  storeEntitlement,
} from '@/domain/contexts/athletes'
import type { JobsConnection } from '@/domain/db/connection'
import type { LaunchSettings } from '@/domain/platform/launch'
import {
  messageIdFor,
  type QueuedMessage,
  recordMessage,
} from '@/domain/outbox'

import { askEveryoneFor } from './asks'
import { type Delivered, handledWithoutWork } from './handled'
import { RetryLater } from './retry'

/**
 * Asks for the Entitlement of each Athlete a webhook names to be read, and
 * counts the new asks. The message is named after the event, so one
 * RevenueCat sends twice asks once. An ID that is no real Athlete's, such as
 * one erased since, asks nothing.
 */
export const receiveRevenueCatWebhook = async (
  connection: JobsConnection,
  event: RevenueCatEvent
): Promise<number> => {
  let asked = 0
  for (const athleteId of event.athleteIds) {
    const isNew = await asRealAthlete(
      connection,
      athleteId,
      async (athlete) => {
        const recorded = await recordMessage(athlete, {
          type: 'read entitlement',
          payload: {},
          id: messageIdFor(`revenuecat:${event.id}:${athleteId}`),
        })
        await noteRevenueCatCustomer(athlete, event.hadTrial)
        return recorded
      }
    )
    if (isNew === true) asked += 1
  }
  return asked
}

/*
 * Stores what RevenueCat says now. Read twice, it stores the same or
 * something newer. A customer RevenueCat does not know keeps what is stored:
 * that says nothing about a subscription having ended, a stored end still
 * ends access on its day, and the nightly run asks again after it. An
 * Athlete whose access starts has their Season Plan drafted again, from what
 * they changed or reported while it stayed as it was.
 */
const readEntitlement = async (
  connection: JobsConnection,
  settings: RevenueCatSettings,
  athleteId: string,
  launch: LaunchSettings
): Promise<EntitlementRefresh> => {
  const readAt = new Date()
  const answer = await readRevenueCat(settings, athleteId, readAt)
  if (answer.outcome !== 'read') return answer
  await asRealAthlete(connection, athleteId, async (athlete) => {
    // Before storing, which leaves the transaction as trainwise_mirror, which cannot add a message.
    if (
      answer.entitlement.active &&
      !(await hasAccess(athlete, launch, readAt))
    )
      await recordMessage(athlete, {
        type: 'season plan inputs changed',
        payload: {},
      })
    await storeEntitlement(athlete, answer.entitlement, readAt)
  })
  return { outcome: 'read' }
}

export const deliverReadEntitlement = async (
  connection: JobsConnection,
  settings: RevenueCatSettings,
  message: QueuedMessage,
  launch: LaunchSettings
): Promise<Delivered> => {
  const answer = await readEntitlement(
    connection,
    settings,
    message.athleteId,
    launch
  )
  if (answer.outcome === 'unavailable')
    throw new RetryLater('RevenueCatUnavailable', answer.retryAfterSeconds)
  return handledWithoutWork(connection, message, answer.outcome)
}

/** Reads the Entitlement of an Athlete who just bought or restored a subscription, while they wait. */
export const refreshEntitlement = async (
  connection: JobsConnection,
  settings: RevenueCatSettings,
  athleteId: string,
  launch: LaunchSettings
): Promise<EntitlementRefresh> => {
  // Noted before asking, so the nightly run finds a purchase RevenueCat does not show yet.
  const noted = await asRealAthlete(connection, athleteId, async (athlete) => {
    await noteRevenueCatCustomer(athlete, false)
    return true
  })
  return noted === true
    ? readEntitlement(connection, settings, athleteId, launch)
    : { outcome: 'not a real athlete' }
}

/** RevenueCat's answer for the console, which stores nothing; a refusal keeps its status, since an error loses it on its way to another Worker. */
export const lookAtRevenueCat = async (
  settings: RevenueCatSettings,
  athleteId: string
): Promise<
  RevenueCatAnswer | { readonly outcome: 'refused'; readonly status: number }
> => {
  try {
    return await readRevenueCat(settings, athleteId, new Date())
  } catch (error) {
    if (!(error instanceof RevenueCatRefused)) throw error
    return { outcome: 'refused', status: error.status }
  }
}

/** Has every Entitlement that gives no access read again, so a webhook that never came, such as a renewal's, is made up for within a day. */
export const askForEntitlements = async (
  connection: JobsConnection,
  now: Date,
  day: string
): Promise<number> =>
  askEveryoneFor(
    connection,
    await connection.acrossAthletes((tx) => athletesWithoutAccess(tx, now)),
    'read entitlement',
    day
  )
