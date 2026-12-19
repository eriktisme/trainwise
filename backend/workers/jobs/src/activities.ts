import * as Sentry from '@sentry/cloudflare'

import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  askForMeasuring,
  type BackgroundBudget,
  athletesConnectedToIntervals,
  catchUpIntervalsActivities,
  type ImportSettings,
  checkIntervalsAccess,
  type CheckingAccess,
  measureIntervalsActivities,
  type RequestBudget,
  syncIntervalsActivity,
  type SyncingActivities,
  type WebhookCheck,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLaterAbout,
  messageIdFor,
  type QueuedMessage,
  recordMessage,
} from '@/domain/outbox'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import { RetryLater } from './retry'

type Delivered = {
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}

// Storing the same Activity twice changes nothing, so a second delivery that gets this far does no harm.
const handledAfter = async (
  connection: JobsConnection,
  message: QueuedMessage,
  syncing: SyncingActivities | CheckingAccess
): Promise<Delivered> => {
  if (syncing.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', syncing.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: syncing.outcome,
  }
}

/** Brings the one Activity a webhook named up to date, acting for the Athlete only through asRealAthlete. */
export const deliverSyncActivity = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> => {
  const { activityId } = message.payload
  if (typeof activityId !== 'string')
    throw new Error('A sync activity message names no Activity.')
  // A burst of webhooks about one Activity costs one request: the last recorded fetches after all of them, even when handled first.
  if (
    await hasLaterAbout(connection, message, {
      key: 'activityId',
      handledToo: true,
    })
  )
    return {
      delivered: await handleOnce(connection, message, async () => {}),
      outcome: 'covered by a later message',
    }
  const syncing = await syncIntervalsActivity(
    connection,
    message.athleteId,
    activityId,
    settings,
    budget
  )
  const delivered = await handledAfter(connection, message, syncing)
  // Once per Sync, so a second delivery counts nothing; a message from before happenedAt was sent has no delay.
  if (delivered.delivered === 'handled') {
    const happenedAt = Date.parse(String(message.payload.happenedAt))
    log({
      service: 'jobs',
      event: OBJECTIVE_EVENTS.activitySynced,
      messageId: message.id,
      athleteId: message.athleteId,
      outcome: syncing.outcome,
      ...(Number.isNaN(happenedAt) ? {} : { delayMs: Date.now() - happenedAt }),
    })
  }
  return delivered
}

// Recorded once per message that asks, so a retried delivery asks for nothing new.
const askForMeasuringAfter = async (
  connection: JobsConnection,
  message: QueuedMessage
): Promise<void> => {
  await asRealAthlete(connection, message.athleteId, (athlete) =>
    askForMeasuring(
      athlete,
      messageIdFor(`measure-activities-after:${message.id}`)
    )
  )
}

/** Reported to Sentry, which opens one issue for every report and emails it, since a silent webhook throws nothing. */
class IntervalsWebhooksSilent extends Error {
  constructor() {
    super('IntervalsWebhooksSilent')
    this.name = 'IntervalsWebhooksSilent'
  }
}

const reportSilentWebhooks = (
  message: QueuedMessage,
  webhooks: WebhookCheck
): void => {
  if ('unchecked' in webhooks) {
    log({
      service: 'jobs',
      event: 'missed webhooks not checked',
      messageId: message.id,
      reason: webhooks.unchecked,
    })
    return
  }
  if (webhooks.missed === 0) return
  log({
    service: 'jobs',
    event: OBJECTIVE_EVENTS.activitiesMissedByWebhooks,
    messageId: message.id,
    athleteId: message.athleteId,
    count: webhooks.missed,
  })
  Sentry.captureException(new IntervalsWebhooksSilent(), {
    contexts: { [ROUTE_CONTEXT]: { pattern: 'nightly catch-up' } },
  })
}

/*
 * The nightly pass for one Athlete, which fetches whatever a webhook missed,
 * then asks for anything not yet measured, which is how Activities stored
 * before measuring existed are measured, a batch at a time.
 */
export const deliverCatchUp = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> => {
  const syncing = await catchUpIntervalsActivities(
    connection,
    message.athleteId,
    settings,
    budget
  )
  if (syncing.outcome === 'synced')
    await askForMeasuringAfter(connection, message)
  const delivered = await handledAfter(connection, message, syncing)
  // Once per catch-up, so a second delivery reports nothing new.
  if (syncing.outcome === 'synced' && delivered.delivered === 'handled')
    reportSilentWebhooks(message, syncing.webhooks)
  return delivered
}

/*
 * Measures the newest of the Athlete's Activities still waiting, and asks for
 * the next batch while more wait. A later message covers this one, so a burst
 * of webhooks costs one pass.
 */
export const deliverMeasureActivities = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: BackgroundBudget,
  message: QueuedMessage
): Promise<Delivered> => {
  if (await hasLaterAbout(connection, message))
    return {
      delivered: await handleOnce(connection, message, async () => {}),
      outcome: 'covered by a later message',
    }
  const measuring = await measureIntervalsActivities(
    connection,
    message.athleteId,
    settings,
    budget
  )
  if (measuring.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', measuring.retryAfterSeconds)
  const more = measuring.outcome === 'measured' && measuring.more
  if (more) await askForMeasuringAfter(connection, message)
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: more ? 'measured, more waiting' : measuring.outcome,
  }
}

/** Intervals.icu said the Athlete changed what TrainWise may read, so it reads their account once to see whether it still may. */
export const deliverCheckAccess = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budget: RequestBudget,
  message: QueuedMessage
): Promise<Delivered> =>
  handledAfter(
    connection,
    message,
    await checkIntervalsAccess(connection, message.athleteId, settings, budget)
  )

/*
 * Asks for the nightly pass for every real Athlete whose Connection still
 * works, one message each, with an ID made from the Athlete and the day, so
 * a retried step records nothing new.
 */
export const askForCatchUps = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(
    athletesConnectedToIntervals
  )
  let asked = 0
  for (const athleteId of connected) {
    const recorded = await asRealAthlete(connection, athleteId, (athlete) =>
      recordMessage(
        { ...athlete, relayAfterCommit: () => {} },
        {
          type: 'catch up activities',
          payload: {},
          id: messageIdFor(`catch-up-activities:${athleteId}:${day}`),
        }
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
