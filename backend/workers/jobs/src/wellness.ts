import { asRealAthlete } from '@/domain/contexts/athletes'
import {
  askForNightlyWellness,
  athletesConnectedToIntervals,
  type ImportSettings,
  type RequestBudget,
  syncIntervalsWellness,
  wellnessWindowOf,
} from '@/domain/contexts/providers'
import type { JobsConnection } from '@/domain/db/connection'
import { handleOnce, hasLaterAbout, type QueuedMessage } from '@/domain/outbox'

import { RetryLater } from './retry'

/*
 * Brings the Athlete's wellness of the days the message names in from
 * Intervals.icu. A later message for the same days covers this one, so a
 * burst costs one request, while one year of the Import's history is never
 * covered by another; each year whose wellness reaches back into its first
 * month asks for the one before. The history takes the budget's background lane, since
 * nobody waits on it; the morning read, the nightly pass and a webhook do
 * not, since Readiness reads them. Storing the same days twice changes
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
  const window = wellnessWindowOf(message.payload.window)
  if (window === undefined)
    throw new Error('A sync wellness message names no days.')
  if (await hasLaterAbout(connection, message, { key: 'window' }))
    return {
      delivered: await handleOnce(connection, message, async () => {}),
      outcome: 'covered by a later message',
    }
  const { connectedAt, year } = message.payload
  const syncing = await syncIntervalsWellness(
    connection,
    message.athleteId,
    {
      window,
      history:
        typeof connectedAt === 'string' && Number.isInteger(year)
          ? { connectedAt, year: Number(year) }
          : undefined,
    },
    settings,
    message.payload.background === true ? budgets.background : budgets.waitedOn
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
 * still works, one message each, so a morning the phone never asked about is
 * caught. Each ID is made from the Athlete and the day, so a retried step
 * records nothing new.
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
      askForNightlyWellness(
        { ...athlete, relayAfterCommit: () => {} },
        new Date(),
        day
      ).then(() => true)
    )
    if (recorded === true) asked += 1
  }
  return asked
}
