import {
  asRealAthlete,
  athletesWithoutAccess,
  grantEntitlement,
  noteRevenueCatCustomer,
  readRevenueCat,
  type RevenueCatEvent,
  type RevenueCatSettings,
  storeEntitlement,
} from '@/domain/contexts/athletes'
import type { JobsConnection } from '@/domain/db/connection'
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
 * Stores what RevenueCat says now, whatever the webhook that asked said. A
 * second delivery stores the same or something newer. A customer RevenueCat
 * does not know keeps what is stored: that says nothing about a subscription
 * having ended, a stored end still ends access on its day, and the nightly
 * run asks again after it.
 */
export const deliverReadEntitlement = async (
  connection: JobsConnection,
  settings: RevenueCatSettings,
  message: QueuedMessage
): Promise<Delivered> => {
  const { athleteId } = message
  const readAt = new Date()
  const answer = await readRevenueCat(settings, athleteId, readAt)
  if (answer.outcome === 'unavailable')
    throw new RetryLater('RevenueCatUnavailable', answer.retryAfterSeconds)
  if (answer.outcome === 'read')
    await asRealAthlete(connection, athleteId, (athlete) =>
      storeEntitlement(athlete, answer.entitlement, readAt)
    )
  return handledWithoutWork(connection, message, answer.outcome)
}

/** Gives a beta tester access until the launch the message names, and stores it at once rather than wait for RevenueCat's webhook. */
export const deliverGrantBetaAccess = async (
  connection: JobsConnection,
  settings: RevenueCatSettings & { readonly entitlementId: string },
  message: QueuedMessage
): Promise<Delivered> => {
  const { athleteId } = message
  const until = new Date(String(message.payload.until))
  // RevenueCat refuses an end that has passed.
  if (until <= new Date())
    return handledWithoutWork(connection, message, 'launched')
  // Before RevenueCat hears of them: it is never told of a Synthetic Athlete, or of one erased since.
  const isReal = await asRealAthlete(connection, athleteId, async () => true)
  if (isReal !== true)
    return handledWithoutWork(connection, message, 'not a real athlete')
  const answer = await grantEntitlement(settings, athleteId, until)
  if (answer.outcome === 'unavailable')
    throw new RetryLater('RevenueCatUnavailable', answer.retryAfterSeconds)
  return deliverReadEntitlement(connection, settings, message)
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
