import { asRealAthlete } from '@/domain/contexts/athletes'
import type { AthleteScope, JobsConnection } from '@/domain/db/connection'
import { messageIdFor, type MessageType, recordMessage } from '@/domain/outbox'

/** One message to record for an Athlete; its ID is made from `key`, so a repeated ask records nothing new. */
export interface Ask {
  readonly athleteId: string
  readonly key: string
}

/** Records each ask and counts the new ones; given `failed`, one Athlete's failure is handed to it and the rest are still asked. */
export const askEach = async <A extends { readonly athleteId: string }>(
  asks: readonly A[],
  record: (ask: A) => Promise<boolean | undefined>,
  failed?: (error: unknown) => void
): Promise<number> => {
  let asked = 0
  for (const ask of asks) {
    const recorded = await record(ask).catch((error: unknown) => {
      if (failed === undefined) throw error
      failed(error)
      return false
    })
    if (recorded === true) asked += 1
  }
  return asked
}

// Relayed once for them all, by the run that asks, rather than after each.
const askingAs = <T>(
  connection: JobsConnection,
  athleteId: string,
  ask: (athlete: AthleteScope) => Promise<T>
): Promise<T | undefined> =>
  asRealAthlete(connection, athleteId, (athlete) =>
    ask({ ...athlete, relayAfterCommit: () => {} })
  )

/** Records an ask as its Athlete, answering whether it was new. */
export const recordAsk =
  (connection: JobsConnection, type: MessageType) =>
  ({ athleteId, key }: Ask): Promise<boolean | undefined> =>
    askingAs(connection, athleteId, (athlete) =>
      recordMessage(athlete, { type, payload: {}, id: messageIdFor(key) })
    )

/**
 * Has `ask` record a message for each Athlete in turn, for a nightly step.
 * It counts every real Athlete, also one a try of the step before had
 * asked, so the log says how many the night covers.
 */
export const askEveryone = (
  connection: JobsConnection,
  athleteIds: Iterable<string>,
  ask: (athlete: AthleteScope) => Promise<unknown>
): Promise<number> =>
  askEach(
    [...athleteIds].map((athleteId) => ({ athleteId })),
    ({ athleteId }) =>
      askingAs(connection, athleteId, (athlete) =>
        ask(athlete).then(() => true)
      )
  )

/** Has the nightly step ask for one message of `type` for each Athlete, named after them and the day, so a retried step records nothing new. */
export const askEveryoneFor = (
  connection: JobsConnection,
  athleteIds: Iterable<string>,
  type: MessageType,
  day: string
): Promise<number> =>
  askEveryone(connection, athleteIds, (athlete) =>
    recordMessage(athlete, {
      type,
      payload: {},
      id: messageIdFor(
        `${type.replaceAll(' ', '-')}:${athlete.athleteId}:${day}`
      ),
    })
  )
