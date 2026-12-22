import { asRealAthlete } from '@/domain/contexts/athletes'
import type { AthleteScope, JobsConnection } from '@/domain/db/connection'
import {
  handleOnce,
  type QueuedMessage,
  recordHandledIn,
} from '@/domain/outbox'

/** What became of one delivery of a message, and what it did, for the log. */
export interface Delivered {
  readonly delivered: 'handled' | 'duplicate'
  readonly outcome: string
}

/** Records a message handled that asks for no work, or counts a repeat of it. */
export const handledWithoutWork = async (
  connection: JobsConnection,
  message: QueuedMessage,
  outcome: string
): Promise<Delivered> => ({
  delivered: await handleOnce(connection, message, async () => {}),
  outcome,
})

/** Rolls back work whose message turned out to be handled already. */
class AlreadyHandled extends Error {
  override readonly name = 'AlreadyHandled'
}

/**
 * Does a message's work and records it handled in one transaction, the
 * Athlete's, so the two commit together and a message delivered twice does
 * its work once. It acts for the Athlete only through asRealAthlete, never
 * for a Synthetic one, whose message is only recorded. `work` answers what
 * it did; it reads and writes only through the Athlete it is given.
 */
export const handledAsAthlete = async (
  connection: JobsConnection,
  message: QueuedMessage,
  work: (athlete: AthleteScope) => Promise<string>
): Promise<Delivered> => {
  try {
    const outcome = await asRealAthlete(
      connection,
      message.athleteId,
      async (athlete) => {
        const done = await work(athlete)
        // Last, since it takes the relay's role for the rest of the transaction.
        if (!(await recordHandledIn(athlete, message.id)))
          throw new AlreadyHandled()
        return done
      }
    )
    if (outcome !== undefined) return { delivered: 'handled', outcome }
  } catch (error) {
    if (!(error instanceof AlreadyHandled)) throw error
    return handledWithoutWork(connection, message, 'already handled')
  }
  return handledWithoutWork(connection, message, 'not a real athlete')
}
