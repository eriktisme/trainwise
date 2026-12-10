import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  askForWellness,
  athletesConnectedToIntervals,
  type ImportSettings,
  RECENT_WELLNESS_DAYS,
  type RequestBudget,
  syncIntervalsWellness,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  hasLaterAbout,
  messageIdFor,
  type QueuedMessage,
} from '@/domain/outbox'

import { RetryLater } from './retry'

/*
 * Brings the Athlete's wellness of the days the message names in from
 * Intervals.icu. A later message for as many days covers this one, so a
 * burst of webhooks costs one request, while the Import's history is never
 * covered by a webhook's two weeks. The Import's history and the nightly
 * pass take the budget's background lane, since nobody waits on either;
 * a webhook's new morning does not, since Readiness waits on it. Storing the same days twice changes
 * nothing, so a second delivery that gets this far does no harm.
 */
export const deliverSyncWellness = async (
  connection: JobsConnection,
  settings: ImportSettings,
  budgets: {
    readonly waitedOn: RequestBudget
    readonly background: RequestBudget
  },
  message: QueuedMessage
): Promise<{
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}> => {
  const { days, background } = message.payload
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1)
    throw new Error('A sync wellness message names no days.')
  if (await hasLaterAbout(connection, message, 'days'))
    return {
      delivered: await handleOnce(connection, message, async () => {}),
      outcome: 'covered by a later message',
    }
  const syncing = await syncIntervalsWellness(
    connection,
    message.athleteId,
    days,
    settings,
    background === true ? budgets.background : budgets.waitedOn
  )
  if (syncing.outcome === 'unavailable')
    throw new RetryLater('IntervalsUnavailable', syncing.retryAfterSeconds)
  return {
    delivered: await handleOnce(connection, message, async () => {}),
    outcome: syncing.outcome,
  }
}

/*
 * The nightly pass for wellness, for every real Athlete whose Connection
 * still works, one message each, so a missed webhook is caught. Each ID is
 * made from the Athlete and the day, so a retried step records nothing new.
 */
export const askForWellnessCatchUps = async (
  connection: JobsConnection,
  day: string
): Promise<number> => {
  const connected = await connection.acrossAthletes(
    athletesConnectedToIntervals
  )
  let asked = 0
  for (const athleteId of connected) {
    const recorded = await asRealAthlete(connection, athleteId, (athlete) =>
      askForWellness(
        { ...athlete, relayAfterCommit: () => {} },
        { days: RECENT_WELLNESS_DAYS, background: true },
        messageIdFor(`catch-up-wellness:${athleteId}:${day}`)
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
